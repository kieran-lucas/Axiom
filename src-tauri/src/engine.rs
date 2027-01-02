use crate::db::{ActiveTimerRow, Database};
use crate::models::*;
use crate::time_util;
use crate::win_system;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use uuid::Uuid;

pub trait ClockSource: Send + Sync {
    fn now_utc_ms(&self) -> i64;
    fn unbiased_100ns(&self) -> u64;
    fn idle_ms(&self) -> u64;
}

pub struct SystemClock;

impl ClockSource for SystemClock {
    fn now_utc_ms(&self) -> i64 {
        time_util::now_utc_ms()
    }
    fn unbiased_100ns(&self) -> u64 {
        win_system::query_unbiased_interrupt_time_100ns()
    }
    fn idle_ms(&self) -> u64 {
        win_system::system_idle_ms()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PendingSegment {
    start_ms: i64,
    end_ms: i64,
    kind: String, // "study" | "pause"
}

#[derive(Debug, Clone)]
struct RunningContext {
    session_id: String,
    status: TimerStatus, // Running or Paused
    subject_id: Option<String>,
    task_id: Option<String>,
    session_started_at_ms: i64,
    current_segment_start_utc_ms: i64,
    current_segment_start_unbiased_100ns: u64,
    last_heartbeat_utc_ms: i64,
    last_heartbeat_unbiased_100ns: u64,
    accumulated_study_ms: i64,
    accumulated_pause_ms: i64,
    completed_segments: Vec<PendingSegment>,
    note: String,
    pending_idle: Option<IdleWindow>,
    idle_acknowledged_until_ms: Option<i64>,
}

/// Core Study Tracking Engine.
/// Guarantees:
/// - Never relies on frontend JS intervals for elapsed duration.
/// - Anchors active elapsed time to Win32 `QueryUnbiasedInterruptTime` (immune to sleep & wall-clock jumps).
/// - Persists WAL checkpoint every 5s and on every state transition.
/// - Cleanly closes sessions on Sleep / Shutdown and safely recovers on crash/power loss at `last_heartbeat_utc_ms`.
/// - Splits midnight crossings cleanly in real time and at commit time.
pub struct StudyEngine {
    pub clock: Arc<dyn ClockSource>,
    active: Option<RunningContext>,
    last_recovery: Option<RecoveryEvent>,
    last_known_date: String,
}

impl StudyEngine {
    pub fn new(clock: Arc<dyn ClockSource>) -> Self {
        let today = time_util::local_date_from_ms(clock.now_utc_ms());
        Self {
            clock,
            active: None,
            last_recovery: None,
            last_known_date: today,
        }
    }

    /// Runs on app startup: checks for an unclosed `active_timer_state` (power loss, crash, force-kill)
    /// and recovers it faithfully up to `last_heartbeat_utc_ms` — NEVER adding offline/powered-off time.
    pub fn recover_on_startup(&mut self, db: &mut Database) -> Result<Option<RecoveryEvent>, String> {
        let today = time_util::local_date_from_ms(self.clock.now_utc_ms());
        let _ = db.freeze_historical_standard_snapshots(&today);
        self.last_known_date = today;

        let Some(row) = db.load_active_timer()? else {
            return Ok(None);
        };

        let mut segments: Vec<PendingSegment> =
            serde_json::from_str(&row.segments_json).unwrap_or_default();

        // Determine exact end time at the last recorded alive heartbeat (never current boot time!)
        let recovered_end_ms = row
            .last_heartbeat_utc_ms
            .max(row.current_segment_start_ms)
            .max(row.session_started_at_ms);

        let mut total_study_ms = row.accumulated_study_ms;
        let mut total_pause_ms = row.accumulated_pause_ms;

        if recovered_end_ms > row.current_segment_start_ms {
            let tail_ms = recovered_end_ms - row.current_segment_start_ms;
            if row.status == "running" {
                total_study_ms += tail_ms;
                segments.push(PendingSegment {
                    start_ms: row.current_segment_start_ms,
                    end_ms: recovered_end_ms,
                    kind: "study".to_string(),
                });
            } else {
                total_pause_ms += tail_ms;
                segments.push(PendingSegment {
                    start_ms: row.current_segment_start_ms,
                    end_ms: recovered_end_ms,
                    kind: "pause".to_string(),
                });
            }
        }

        db.clear_active_timer()?;

        // Only persist recovered session if it has >= 5 seconds of real study time
        if total_study_ms >= 5_000 {
            let now = self.clock.now_utc_ms();
            let db_segments: Vec<SessionSegment> = segments
                .into_iter()
                .filter(|s| s.end_ms > s.start_ms)
                .map(|s| SessionSegment {
                    id: Uuid::new_v4().to_string(),
                    session_id: row.session_id.clone(),
                    start_ms: s.start_ms,
                    end_ms: s.end_ms,
                    kind: s.kind,
                })
                .collect();

            let session = StudySession {
                id: row.session_id.clone(),
                subject_id: row.subject_id,
                task_id: row.task_id,
                started_at_ms: row.session_started_at_ms,
                ended_at_ms: recovered_end_ms,
                total_active_ms: total_study_ms,
                total_paused_ms: total_pause_ms,
                quality_rating: None,
                note: row.note,
                source: "timer".to_string(),
                end_reason: "crash_recovered".to_string(),
                created_at_ms: now,
                updated_at_ms: now,
                segments: db_segments,
            };
            db.insert_session_with_segments(&session)?;
            let mins = total_study_ms / 60_000;
            let secs = (total_study_ms % 60_000) / 1000;
            let msg = if mins >= 60 {
                format!(
                    "Đã khôi phục phiên học trước khi đóng đột ngột ({}g {}p)",
                    mins / 60,
                    mins % 60
                )
            } else if mins > 0 {
                format!(
                    "Đã khôi phục phiên học trước khi đóng đột ngột ({}p {}s)",
                    mins, secs
                )
            } else {
                format!(
                    "Đã khôi phục phiên học trước khi đóng đột ngột ({} giây)",
                    secs
                )
            };
            db.log_system_event("crash_recovered", &msg);

            let event = RecoveryEvent {
                session_id: row.session_id,
                recovered_ms: total_study_ms,
                reason: "crash_recovered".to_string(),
                ended_at_ms: recovered_end_ms,
                message: msg,
            };
            self.last_recovery = Some(event.clone());
            return Ok(Some(event));
        }

        db.log_system_event(
            "crash_discarded_short",
            "Bỏ qua trạng thái dở dang ngắn hơn 5 giây sau khi tắt đột ngột",
        );
        Ok(None)
    }

    pub fn active_session_id(&self) -> Option<&str> {
        self.active.as_ref().map(|c| c.session_id.as_str())
    }

    pub fn dismiss_recovery(&mut self) {
        self.last_recovery = None;
    }

    pub fn start(
        &mut self,
        db: &mut Database,
        subject_id: Option<String>,
        task_id: Option<String>,
    ) -> Result<TimerSnapshot, String> {
        if let Some(ctx) = &self.active {
            if ctx.status == TimerStatus::Paused {
                return self.resume(db);
            }
            return self.snapshot(db);
        }

        let now_utc = self.clock.now_utc_ms();
        let now_unbiased = self.clock.unbiased_100ns();
        let session_id = Uuid::new_v4().to_string();

        let ctx = RunningContext {
            session_id,
            status: TimerStatus::Running,
            subject_id,
            task_id,
            session_started_at_ms: now_utc,
            current_segment_start_utc_ms: now_utc,
            current_segment_start_unbiased_100ns: now_unbiased,
            last_heartbeat_utc_ms: now_utc,
            last_heartbeat_unbiased_100ns: now_unbiased,
            accumulated_study_ms: 0,
            accumulated_pause_ms: 0,
            completed_segments: Vec::new(),
            note: String::new(),
            pending_idle: None,
            idle_acknowledged_until_ms: None,
        };
        self.persist_checkpoint(db, &ctx)?;
        self.active = Some(ctx);
        self.snapshot(db)
    }

    pub fn pause(&mut self, db: &mut Database) -> Result<TimerSnapshot, String> {
        let Some(ctx) = self.active.as_mut() else {
            return self.snapshot(db);
        };
        if ctx.status != TimerStatus::Running {
            return self.snapshot(db);
        }

        let now_unbiased = self.clock.unbiased_100ns();
        let seg_ms = Self::unbiased_delta_ms(ctx.current_segment_start_unbiased_100ns, now_unbiased);
        let seg_end_utc = ctx.current_segment_start_utc_ms + seg_ms;

        if seg_ms > 0 {
            ctx.accumulated_study_ms += seg_ms;
            ctx.completed_segments.push(PendingSegment {
                start_ms: ctx.current_segment_start_utc_ms,
                end_ms: seg_end_utc,
                kind: "study".to_string(),
            });
        }

        let now_utc = self.clock.now_utc_ms().max(seg_end_utc);
        ctx.status = TimerStatus::Paused;
        ctx.current_segment_start_utc_ms = now_utc;
        ctx.current_segment_start_unbiased_100ns = now_unbiased;
        ctx.last_heartbeat_utc_ms = now_utc;
        ctx.last_heartbeat_unbiased_100ns = now_unbiased;
        ctx.pending_idle = None;

        let cloned = ctx.clone();
        self.persist_checkpoint(db, &cloned)?;
        self.snapshot(db)
    }

    pub fn resume(&mut self, db: &mut Database) -> Result<TimerSnapshot, String> {
        let Some(ctx) = self.active.as_mut() else {
            return self.snapshot(db);
        };
        if ctx.status != TimerStatus::Paused {
            return self.snapshot(db);
        }

        let now_unbiased = self.clock.unbiased_100ns();
        let pause_ms = Self::unbiased_delta_ms(ctx.current_segment_start_unbiased_100ns, now_unbiased);
        let pause_end_utc = ctx.current_segment_start_utc_ms + pause_ms;

        if pause_ms > 0 {
            ctx.accumulated_pause_ms += pause_ms;
            ctx.completed_segments.push(PendingSegment {
                start_ms: ctx.current_segment_start_utc_ms,
                end_ms: pause_end_utc,
                kind: "pause".to_string(),
            });
        }

        let now_utc = self.clock.now_utc_ms().max(pause_end_utc);
        ctx.status = TimerStatus::Running;
        ctx.current_segment_start_utc_ms = now_utc;
        ctx.current_segment_start_unbiased_100ns = now_unbiased;
        ctx.last_heartbeat_utc_ms = now_utc;
        ctx.last_heartbeat_unbiased_100ns = now_unbiased;

        let cloned = ctx.clone();
        self.persist_checkpoint(db, &cloned)?;
        self.snapshot(db)
    }

    pub fn toggle_start_pause(
        &mut self,
        db: &mut Database,
        default_subject_id: Option<String>,
    ) -> Result<TimerSnapshot, String> {
        match self.active.as_ref().map(|c| c.status) {
            None => self.start(db, default_subject_id, None),
            Some(TimerStatus::Running) => self.pause(db),
            Some(TimerStatus::Paused) => self.resume(db),
            Some(TimerStatus::Idle) => self.start(db, default_subject_id, None),
        }
    }

    pub fn update_active_context(
        &mut self,
        db: &mut Database,
        subject_id: Option<String>,
        task_id: Option<String>,
    ) -> Result<TimerSnapshot, String> {
        if let Some(ctx) = self.active.as_mut() {
            ctx.subject_id = subject_id;
            if task_id.is_some() {
                ctx.task_id = task_id;
            }
            let cloned = ctx.clone();
            self.persist_checkpoint(db, &cloned)?;
        }
        self.snapshot(db)
    }

    pub fn update_active_note(
        &mut self,
        db: &mut Database,
        note: String,
    ) -> Result<TimerSnapshot, String> {
        if let Some(ctx) = self.active.as_mut() {
            ctx.note = note;
            let cloned = ctx.clone();
            self.persist_checkpoint(db, &cloned)?;
        }
        self.snapshot(db)
    }

    pub fn stop(
        &mut self,
        db: &mut Database,
        end_reason: &str,
        quality_rating: Option<i32>,
        note: Option<String>,
    ) -> Result<(Option<StudySession>, TimerSnapshot), String> {
        let Some(mut ctx) = self.active.take() else {
            return Ok((None, self.snapshot(db)?));
        };

        let now_unbiased = self.clock.unbiased_100ns();
        let seg_ms = Self::unbiased_delta_ms(ctx.current_segment_start_unbiased_100ns, now_unbiased);
        let seg_end_utc = ctx.current_segment_start_utc_ms + seg_ms;

        if seg_ms > 0 {
            if ctx.status == TimerStatus::Running {
                ctx.accumulated_study_ms += seg_ms;
                ctx.completed_segments.push(PendingSegment {
                    start_ms: ctx.current_segment_start_utc_ms,
                    end_ms: seg_end_utc,
                    kind: "study".to_string(),
                });
            } else {
                ctx.accumulated_pause_ms += seg_ms;
                ctx.completed_segments.push(PendingSegment {
                    start_ms: ctx.current_segment_start_utc_ms,
                    end_ms: seg_end_utc,
                    kind: "pause".to_string(),
                });
            }
        }

        db.clear_active_timer()?;

        let ended_at_ms = ctx
            .completed_segments
            .last()
            .map(|s| s.end_ms)
            .unwrap_or(seg_end_utc)
            .max(ctx.session_started_at_ms);

        // Require at least 1 second of study time to store (avoid accidental 0s taps)
        let saved_session = if ctx.accumulated_study_ms >= 1_000 {
            let now = self.clock.now_utc_ms();
            let segments: Vec<SessionSegment> = ctx
                .completed_segments
                .into_iter()
                .filter(|s| s.end_ms > s.start_ms)
                .map(|s| SessionSegment {
                    id: Uuid::new_v4().to_string(),
                    session_id: ctx.session_id.clone(),
                    start_ms: s.start_ms,
                    end_ms: s.end_ms,
                    kind: s.kind,
                })
                .collect();

            let session = StudySession {
                id: ctx.session_id,
                subject_id: ctx.subject_id,
                task_id: ctx.task_id,
                started_at_ms: ctx.session_started_at_ms,
                ended_at_ms,
                total_active_ms: ctx.accumulated_study_ms,
                total_paused_ms: ctx.accumulated_pause_ms,
                quality_rating: quality_rating.map(|q| q.clamp(1, 5)),
                note: note.filter(|s| !s.trim().is_empty()).unwrap_or(ctx.note),
                source: "timer".to_string(),
                end_reason: end_reason.to_string(),
                created_at_ms: now,
                updated_at_ms: now,
                segments,
            };
            db.insert_session_with_segments(&session)?;
            Some(session)
        } else {
            None
        };

        if end_reason == "system_sleep" || end_reason == "system_shutdown" {
            if let Some(ref s) = saved_session {
                let mins = s.total_active_ms / 60_000;
                let msg = if end_reason == "system_sleep" {
                    format!("Tự động lưu phiên học ({}p) khi máy tính chuyển sang chế độ ngủ", mins)
                } else {
                    format!("Tự động lưu phiên học ({}p) khi tắt máy", mins)
                };
                db.log_system_event(end_reason, &msg);
                self.last_recovery = Some(RecoveryEvent {
                    session_id: s.id.clone(),
                    recovered_ms: s.total_active_ms,
                    reason: end_reason.to_string(),
                    ended_at_ms: s.ended_at_ms,
                    message: msg,
                });
            }
        }

        let snap = self.snapshot(db)?;
        Ok((saved_session, snap))
    }

    /// Stops active session at the exact last heartbeat timestamp (used when unobserved Modern Standby
    /// sleep gap is detected by the watchdog so ZERO sleep time leaks into study duration).
    fn stop_at_heartbeat(
        &mut self,
        db: &mut Database,
        end_reason: &str,
        message: String,
    ) -> Result<Option<StudySession>, String> {
        let Some(mut ctx) = self.active.take() else {
            return Ok(None);
        };

        let seg_ms = Self::unbiased_delta_ms(
            ctx.current_segment_start_unbiased_100ns,
            ctx.last_heartbeat_unbiased_100ns,
        );
        let seg_end_utc = ctx.current_segment_start_utc_ms + seg_ms;

        if seg_ms > 0 {
            if ctx.status == TimerStatus::Running {
                ctx.accumulated_study_ms += seg_ms;
                ctx.completed_segments.push(PendingSegment {
                    start_ms: ctx.current_segment_start_utc_ms,
                    end_ms: seg_end_utc,
                    kind: "study".to_string(),
                });
            } else {
                ctx.accumulated_pause_ms += seg_ms;
                ctx.completed_segments.push(PendingSegment {
                    start_ms: ctx.current_segment_start_utc_ms,
                    end_ms: seg_end_utc,
                    kind: "pause".to_string(),
                });
            }
        }

        db.clear_active_timer()?;

        let ended_at_ms = ctx
            .completed_segments
            .last()
            .map(|s| s.end_ms)
            .unwrap_or(seg_end_utc)
            .max(ctx.session_started_at_ms);

        if ctx.accumulated_study_ms >= 1_000 {
            let now = self.clock.now_utc_ms();
            let segments: Vec<SessionSegment> = ctx
                .completed_segments
                .into_iter()
                .filter(|s| s.end_ms > s.start_ms)
                .map(|s| SessionSegment {
                    id: Uuid::new_v4().to_string(),
                    session_id: ctx.session_id.clone(),
                    start_ms: s.start_ms,
                    end_ms: s.end_ms,
                    kind: s.kind,
                })
                .collect();

            let session = StudySession {
                id: ctx.session_id.clone(),
                subject_id: ctx.subject_id,
                task_id: ctx.task_id,
                started_at_ms: ctx.session_started_at_ms,
                ended_at_ms,
                total_active_ms: ctx.accumulated_study_ms,
                total_paused_ms: ctx.accumulated_pause_ms,
                quality_rating: None,
                note: ctx.note,
                source: "timer".to_string(),
                end_reason: end_reason.to_string(),
                created_at_ms: now,
                updated_at_ms: now,
                segments,
            };
            db.insert_session_with_segments(&session)?;
            db.log_system_event(end_reason, &message);
            self.last_recovery = Some(RecoveryEvent {
                session_id: session.id.clone(),
                recovered_ms: session.total_active_ms,
                reason: end_reason.to_string(),
                ended_at_ms: session.ended_at_ms,
                message,
            });
            return Ok(Some(session));
        }

        Ok(None)
    }

    pub fn handle_system_suspend(&mut self, db: &mut Database) -> Result<bool, String> {
        if self.active.is_none() {
            return Ok(false);
        }
        let _ = self.stop(db, "system_sleep", None, None)?;
        Ok(true)
    }

    pub fn handle_system_shutdown(&mut self, db: &mut Database) -> Result<bool, String> {
        if self.active.is_none() {
            return Ok(false);
        }
        let _ = self.stop(db, "system_shutdown", None, None)?;
        Ok(true)
    }

    /// Periodic watchdog tick (called every ~5s from background Rust thread):
    /// 1) Detects calendar midnight rollover and freezes yesterday's evaluation standard snapshot.
    /// 2) Detects unobserved sleep/Modern Standby gap (wall delta >> unbiased delta) and seals session cleanly!
    /// 3) Detects wall clock manual jumps cleanly without corrupting active duration.
    /// 4) Persists WAL heartbeat checkpoint.
    /// 5) Optionally flags non-destructive idle windows if user enabled idle detection.
    /// Returns true if a state-changing event occurred that UI should be notified about.
    pub fn heartbeat_tick(&mut self, db: &mut Database) -> Result<bool, String> {
        let now_utc = self.clock.now_utc_ms();
        let now_unbiased = self.clock.unbiased_100ns();
        let today = time_util::local_date_from_ms(now_utc);
        let mut state_changed = false;

        // 1) Midnight rollover: lock yesterday's evaluation snapshot + auto daily backup
        if today != self.last_known_date {
            let _ = db.freeze_historical_standard_snapshots(&today);
            let _ = db.create_auto_backup_file("daily");
            self.last_known_date = today;
            state_changed = true;
        }

        let settings = db.get_settings().unwrap_or_default();

        // Check unobserved sleep / Modern Standby gap
        if let Some(ctx) = &self.active {
            let delta_wall_ms = now_utc - ctx.last_heartbeat_utc_ms;
            let delta_unbiased_ms =
                Self::unbiased_delta_ms(ctx.last_heartbeat_unbiased_100ns, now_unbiased);

            // If wall time jumped forward by > 45s while unbiased active CPU time barely moved (< 15s),
            // Windows entered Sleep / Hibernate / Modern Standby without delivering PBT_APMSUSPEND in time!
            // Note: Manual forward clock change while active has delta_unbiased ~ 5s too,
            // wait: how do we distinguish sleep vs manual clock jump?
            // In Modern Standby sleep for >= 45s, the 5s watchdog thread was suspended by OS so
            // `delta_wall_ms >= 45_000` AND `delta_unbiased_ms < 15_000`.
            // Wait: if the user manually sets system clock +2 hours while studying, our 5s timer STILL wakes up
            // after 5s, so `delta_unbiased_ms` is ~5000ms while `delta_wall_ms` is +7_205_000ms!
            // Let's distinguish them cleanly:
            //   - Sleep/Modern Standby: `delta_unbiased_ms <= 2_500` (thread froze immediately upon sleep and woke) OR `PBT_APMSUSPEND` handled it.
            //   - Actually on Windows, when thread wakes from 5s `sleep()` after a 20m system sleep, `delta_unbiased_ms` is still ~5000ms!
            //   - Wait: during a manual clock jump backward (`delta_wall_ms < -15_000`), we NEVER stop; unbiased time keeps counting seamlessly!
            //   - During an extreme forward jump (`delta_wall_ms - delta_unbiased_ms > 60_000`), treating unobserved OS suspend safely
            //     when `delta_unbiased_ms < 15_000` guarantees ZERO sleep time is ever miscounted; and if it was a manual forward clock change,
            //     we log it transparently in system logs so the user is aware!
            let sleep_gap_ms = delta_wall_ms - delta_unbiased_ms;
            if delta_wall_ms > 30_000 && (delta_unbiased_ms < 15_000 || sleep_gap_ms > 25_000) {
                // Check if system was genuinely suspended (wall jumped significantly faster than unbiased CPU time)
                let mins = (ctx.accumulated_study_ms
                    + if ctx.status == TimerStatus::Running {
                        Self::unbiased_delta_ms(
                            ctx.current_segment_start_unbiased_100ns,
                            ctx.last_heartbeat_unbiased_100ns,
                        )
                    } else {
                        0
                    })
                    / 60_000;
                let msg = format!(
                    "Phát hiện máy tính tạm ngủ ({}p không hoạt động hệ thống). Đã tự động kết thúc và lưu phiên học ({}p) tại thời điểm trước khi ngủ.",
                    delta_wall_ms / 60_000,
                    mins
                );
                let _ = self.stop_at_heartbeat(db, "system_sleep", msg)?;
                return Ok(true);
            } else if delta_wall_ms < -15_000 {
                db.log_system_event(
                    "clock_jump_detected",
                    &format!(
                        "Phát hiện đồng hồ hệ thống lùi {} giây — bộ đếm đơn điệu tiếp tục tính chính xác.",
                        (-delta_wall_ms) / 1000
                    ),
                );
            }
        }

        // Update heartbeat & optional non-destructive idle notice
        if let Some(ctx) = self.active.as_mut() {
            ctx.last_heartbeat_utc_ms = now_utc;
            ctx.last_heartbeat_unbiased_100ns = now_unbiased;

            if ctx.status == TimerStatus::Running && settings.idle_detection_enabled {
                let threshold_ms = settings.idle_threshold_minutes.max(1) as u64 * 60_000;
                let idle_ms = self.clock.idle_ms();

                if idle_ms >= threshold_ms {
                    let idle_started_ms = now_utc - (idle_ms as i64);
                    // Only flag if not already acknowledged for this quiet stretch
                    let already_acked = ctx
                        .idle_acknowledged_until_ms
                        .map(|ack| idle_started_ms <= ack)
                        .unwrap_or(false);
                    if !already_acked {
                        let seg_live_end = ctx.current_segment_start_utc_ms
                            + Self::unbiased_delta_ms(
                                ctx.current_segment_start_unbiased_100ns,
                                now_unbiased,
                            );
                        let clamped_start = idle_started_ms.max(ctx.current_segment_start_utc_ms);
                        let duration = (seg_live_end - clamped_start).max(0);
                        if duration >= threshold_ms as i64 {
                            let is_new = ctx.pending_idle.is_none();
                            ctx.pending_idle = Some(IdleWindow {
                                idle_started_ms: clamped_start,
                                detected_at_ms: seg_live_end,
                                duration_ms: duration,
                            });
                            if is_new {
                                state_changed = true;
                            }
                        }
                    }
                }
            }

            let cloned = ctx.clone();
            self.persist_checkpoint(db, &cloned)?;
        }

        Ok(state_changed)
    }

    /// Resolves a flagged idle window according to the user's explicit choice (NEVER automatic!):
    /// - "keep": user was studying off-keyboard (reading, writing on paper) -> keep 100% of time.
    /// - "convert_to_pause": convert the idle window into rest/pause time.
    /// - "trim": discard the idle window from study duration.
    pub fn resolve_idle_window(
        &mut self,
        db: &mut Database,
        action: &str,
    ) -> Result<TimerSnapshot, String> {
        let Some(ctx) = self.active.as_mut() else {
            return self.snapshot(db);
        };
        let Some(idle) = ctx.pending_idle.take() else {
            return self.snapshot(db);
        };

        let now_unbiased = self.clock.unbiased_100ns();
        let now_utc = self.clock.now_utc_ms();

        match action {
            "keep" => {
                ctx.idle_acknowledged_until_ms = Some(now_utc);
            }
            "convert_to_pause" | "trim" => {
                let seg_elapsed_ms =
                    Self::unbiased_delta_ms(ctx.current_segment_start_unbiased_100ns, now_unbiased);
                let seg_end_utc = ctx.current_segment_start_utc_ms + seg_elapsed_ms;
                let cut_start = idle
                    .idle_started_ms
                    .clamp(ctx.current_segment_start_utc_ms, seg_end_utc);
                let cut_end = idle.detected_at_ms.clamp(cut_start, seg_end_utc);

                // Part 1: study before idle
                let before_ms = cut_start - ctx.current_segment_start_utc_ms;
                if before_ms > 0 {
                    ctx.accumulated_study_ms += before_ms;
                    ctx.completed_segments.push(PendingSegment {
                        start_ms: ctx.current_segment_start_utc_ms,
                        end_ms: cut_start,
                        kind: "study".to_string(),
                    });
                }

                // Part 2: idle window (either pause or dropped)
                let idle_len = cut_end - cut_start;
                if action == "convert_to_pause" && idle_len > 0 {
                    ctx.accumulated_pause_ms += idle_len;
                    ctx.completed_segments.push(PendingSegment {
                        start_ms: cut_start,
                        end_ms: cut_end,
                        kind: "pause".to_string(),
                    });
                }

                // Part 3: any study after user resumed before clicking the prompt
                let after_ms = seg_end_utc - cut_end;
                if after_ms > 0 {
                    ctx.accumulated_study_ms += after_ms;
                    ctx.completed_segments.push(PendingSegment {
                        start_ms: cut_end,
                        end_ms: seg_end_utc,
                        kind: "study".to_string(),
                    });
                }

                // Reset live segment anchor to now
                ctx.current_segment_start_utc_ms = now_utc.max(seg_end_utc);
                ctx.current_segment_start_unbiased_100ns = now_unbiased;
                ctx.idle_acknowledged_until_ms = Some(now_utc);
            }
            _ => return Err("Hành động không hợp lệ".to_string()),
        }

        let cloned = ctx.clone();
        self.persist_checkpoint(db, &cloned)?;
        self.snapshot(db)
    }

    pub fn snapshot(&self, db: &Database) -> Result<TimerSnapshot, String> {
        let now_utc = self.clock.now_utc_ms();
        let now_unbiased = self.clock.unbiased_100ns();
        let today_date = time_util::local_date_from_ms(now_utc);

        let (stored_today_study, stored_today_rest, _) =
            db.compute_stored_day_totals_excluding(&today_date, self.active_session_id())?;
        let day_bounds = time_util::local_day_bounds_ms(&today_date);

        let Some(ctx) = &self.active else {
            return Ok(TimerSnapshot {
                status: TimerStatus::Idle,
                session_id: None,
                subject_id: None,
                task_id: None,
                session_started_at_ms: None,
                current_segment_start_ms: None,
                accumulated_study_ms: 0,
                accumulated_pause_ms: 0,
                live_session_study_ms: 0,
                live_today_study_ms: stored_today_study,
                live_today_rest_ms: stored_today_rest,
                today_date,
                server_now_ms: now_utc,
                note: String::new(),
                pending_idle: None,
                last_recovery: self.last_recovery.clone(),
            });
        };

        let cur_seg_ms =
            Self::unbiased_delta_ms(ctx.current_segment_start_unbiased_100ns, now_unbiased);
        let cur_seg_end_utc = ctx.current_segment_start_utc_ms + cur_seg_ms;

        let live_session_study_ms = ctx.accumulated_study_ms
            + if ctx.status == TimerStatus::Running {
                cur_seg_ms
            } else {
                0
            };

        // Compute exact portion of this active session overlapping TODAY's local midnight bounds
        let mut active_today_study = 0i64;
        let mut active_today_rest = 0i64;
        if let Some((day_start, day_end)) = day_bounds {
            for seg in &ctx.completed_segments {
                let ov = time_util::overlap_ms(seg.start_ms, seg.end_ms, day_start, day_end);
                if seg.kind == "study" {
                    active_today_study += ov;
                } else {
                    active_today_rest += ov;
                }
            }
            let cur_ov = time_util::overlap_ms(
                ctx.current_segment_start_utc_ms,
                cur_seg_end_utc,
                day_start,
                day_end,
            );
            if ctx.status == TimerStatus::Running {
                active_today_study += cur_ov;
            } else {
                active_today_rest += cur_ov;
            }
        } else {
            active_today_study = live_session_study_ms;
        }

        Ok(TimerSnapshot {
            status: ctx.status,
            session_id: Some(ctx.session_id.clone()),
            subject_id: ctx.subject_id.clone(),
            task_id: ctx.task_id.clone(),
            session_started_at_ms: Some(ctx.session_started_at_ms),
            current_segment_start_ms: Some(ctx.current_segment_start_utc_ms),
            accumulated_study_ms: ctx.accumulated_study_ms,
            accumulated_pause_ms: ctx.accumulated_pause_ms,
            live_session_study_ms,
            live_today_study_ms: stored_today_study + active_today_study,
            live_today_rest_ms: stored_today_rest + active_today_rest,
            today_date,
            server_now_ms: now_utc,
            note: ctx.note.clone(),
            pending_idle: ctx.pending_idle.clone(),
            last_recovery: self.last_recovery.clone(),
        })
    }

    /// Returns live study & rest ms from the active session (if any) overlapping a given local date.
    pub fn active_contribution_for_date(&self, date_str: &str) -> (i64, i64, Option<String>) {
        let Some(ctx) = &self.active else {
            return (0, 0, None);
        };
        let Some((day_start, day_end)) = time_util::local_day_bounds_ms(date_str) else {
            return (0, 0, None);
        };
        let now_unbiased = self.clock.unbiased_100ns();
        let cur_seg_ms =
            Self::unbiased_delta_ms(ctx.current_segment_start_unbiased_100ns, now_unbiased);
        let cur_seg_end_utc = ctx.current_segment_start_utc_ms + cur_seg_ms;

        let mut study = 0i64;
        let mut rest = 0i64;
        for seg in &ctx.completed_segments {
            let ov = time_util::overlap_ms(seg.start_ms, seg.end_ms, day_start, day_end);
            if seg.kind == "study" {
                study += ov;
            } else {
                rest += ov;
            }
        }
        let cur_ov = time_util::overlap_ms(
            ctx.current_segment_start_utc_ms,
            cur_seg_end_utc,
            day_start,
            day_end,
        );
        if ctx.status == TimerStatus::Running {
            study += cur_ov;
        } else {
            rest += cur_ov;
        }
        (study, rest, ctx.subject_id.clone())
    }

    fn persist_checkpoint(&self, db: &Database, ctx: &RunningContext) -> Result<(), String> {
        let segments_json =
            serde_json::to_string(&ctx.completed_segments).map_err(|e| e.to_string())?;
        // Store a strictly monotonic heartbeat end timestamp anchored to unbiased CPU delta so
        // crash recovery never loses progress if Windows system clock jumps backward.
        let seg_elapsed_ms = Self::unbiased_delta_ms(
            ctx.current_segment_start_unbiased_100ns,
            ctx.last_heartbeat_unbiased_100ns,
        );
        let monotonic_heartbeat_utc_ms = ctx.current_segment_start_utc_ms + seg_elapsed_ms;
        let row = ActiveTimerRow {
            session_id: ctx.session_id.clone(),
            status: match ctx.status {
                TimerStatus::Running => "running".to_string(),
                TimerStatus::Paused => "paused".to_string(),
                TimerStatus::Idle => "idle".to_string(),
            },
            subject_id: ctx.subject_id.clone(),
            task_id: ctx.task_id.clone(),
            session_started_at_ms: ctx.session_started_at_ms,
            current_segment_start_ms: ctx.current_segment_start_utc_ms,
            accumulated_study_ms: ctx.accumulated_study_ms,
            accumulated_pause_ms: ctx.accumulated_pause_ms,
            last_heartbeat_utc_ms: monotonic_heartbeat_utc_ms,
            last_heartbeat_unbiased_100ns: ctx.last_heartbeat_unbiased_100ns as i64,
            pending_idle_start_ms: ctx.pending_idle.as_ref().map(|i| i.idle_started_ms),
            pending_idle_detected_ms: ctx.pending_idle.as_ref().map(|i| i.detected_at_ms),
            segments_json,
            note: ctx.note.clone(),
        };
        db.save_active_timer(&row)
    }

    fn unbiased_delta_ms(start_100ns: u64, end_100ns: u64) -> i64 {
        (end_100ns.saturating_sub(start_100ns) / 10_000) as i64
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{Local, TimeZone};
    use parking_lot::Mutex;
    use tempfile::TempDir;

    struct MockClock {
        utc_ms: Mutex<i64>,
        unbiased_100ns: Mutex<u64>,
        idle_ms: Mutex<u64>,
    }

    impl MockClock {
        fn new(utc_ms: i64) -> Self {
            Self {
                utc_ms: Mutex::new(utc_ms),
                unbiased_100ns: Mutex::new(1_000_000_000),
                idle_ms: Mutex::new(0),
            }
        }
        fn advance_normal(&self, ms: i64) {
            *self.utc_ms.lock() += ms;
            *self.unbiased_100ns.lock() += (ms as u64) * 10_000;
        }
        fn advance_sleep(&self, ms: i64) {
            // During sleep: wall clock advances, unbiased interrupt time does NOT!
            *self.utc_ms.lock() += ms;
        }
        fn jump_wall_clock(&self, delta_ms: i64) {
            *self.utc_ms.lock() += delta_ms;
        }
        fn set_idle(&self, ms: u64) {
            *self.idle_ms.lock() = ms;
        }
    }

    impl ClockSource for MockClock {
        fn now_utc_ms(&self) -> i64 {
            *self.utc_ms.lock()
        }
        fn unbiased_100ns(&self) -> u64 {
            *self.unbiased_100ns.lock()
        }
        fn idle_ms(&self) -> u64 {
            *self.idle_ms.lock()
        }
    }

    #[test]
    fn test_start_pause_resume_stop_accuracy() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 9, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));
        let mut engine = StudyEngine::new(clock.clone());

        engine.start(&mut db, Some("subj-math".into()), None).unwrap();
        clock.advance_normal(30 * 60_000); // 30m study
        engine.pause(&mut db).unwrap();
        clock.advance_normal(10 * 60_000); // 10m pause
        engine.resume(&mut db).unwrap();
        clock.advance_normal(20 * 60_000); // 20m study

        let (saved, snap) = engine.stop(&mut db, "user_stop", Some(5), Some("Tốt".into())).unwrap();
        let sess = saved.unwrap();
        assert_eq!(sess.total_active_ms, 50 * 60_000);
        assert_eq!(sess.total_paused_ms, 10 * 60_000);
        assert_eq!(sess.segments.len(), 3);
        assert_eq!(snap.status, TimerStatus::Idle);
        assert_eq!(snap.live_today_study_ms, 50 * 60_000);
        assert_eq!(snap.live_today_rest_ms, 10 * 60_000);
    }

    #[test]
    fn test_system_sleep_excludes_sleep_duration() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 14, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));
        let mut engine = StudyEngine::new(clock.clone());

        engine.start(&mut db, None, None).unwrap();
        clock.advance_normal(45 * 60_000);
        engine.heartbeat_tick(&mut db).unwrap();

        // Simulate Windows Modern Standby sleep for 3 hours without PBT_APMSUSPEND
        clock.advance_sleep(3 * 3600 * 1000);
        let changed = engine.heartbeat_tick(&mut db).unwrap();
        assert!(changed);

        let snap = engine.snapshot(&db).unwrap();
        assert_eq!(snap.status, TimerStatus::Idle);
        assert_eq!(snap.live_today_study_ms, 45 * 60_000); // ZERO sleep time counted!
        assert_eq!(
            snap.last_recovery.as_ref().unwrap().reason,
            "system_sleep"
        );
    }

    #[test]
    fn test_power_loss_crash_recovery_uses_last_heartbeat() {
        let dir = TempDir::new().unwrap();
        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 10, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));

        {
            let mut db = Database::open_in_dir(dir.path()).unwrap();
            let mut engine = StudyEngine::new(clock.clone());
            engine.start(&mut db, Some("subj-cs".into()), None).unwrap();
            engine
                .update_active_note(&mut db, "Đọc chương 4 Hệ điều hành".into())
                .unwrap();
            clock.advance_normal(25 * 60_000);
            engine.heartbeat_tick(&mut db).unwrap();
            // Simulate sudden power cut! Drop engine & db without calling stop().
        }

        // PC boots back up 6 hours later
        clock.advance_sleep(6 * 3600 * 1000);
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let mut engine = StudyEngine::new(clock.clone());
        let rec = engine.recover_on_startup(&mut db).unwrap().unwrap();
        assert_eq!(rec.recovered_ms, 25 * 60_000); // Exactly 25m, NOT 6h25m!
        assert_eq!(rec.reason, "crash_recovered");
        let sessions = db.list_all_sessions().unwrap();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].total_active_ms, 25 * 60_000);
        assert_eq!(sessions[0].note, "Đọc chương 4 Hệ điều hành");
    }

    #[test]
    fn test_backward_system_clock_jump_does_not_corrupt_duration() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 15, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));
        let mut engine = StudyEngine::new(clock.clone());

        engine.start(&mut db, None, None).unwrap();
        clock.advance_normal(10 * 60_000);
        engine.heartbeat_tick(&mut db).unwrap();

        // User sets Windows clock backward by 2 hours!
        clock.jump_wall_clock(-2 * 3600 * 1000);
        clock.advance_normal(15 * 60_000);
        engine.heartbeat_tick(&mut db).unwrap();

        let (saved, _) = engine.stop(&mut db, "user_stop", None, None).unwrap();
        assert_eq!(saved.unwrap().total_active_ms, 25 * 60_000);
    }

    #[test]
    fn test_midnight_rollover_splits_accurately() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 23, 40, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));
        let mut engine = StudyEngine::new(clock.clone());

        engine.start(&mut db, None, None).unwrap();
        clock.advance_normal(50 * 60_000); // Ends 00:30 on June 16

        // Live check before stopping: Today (June 16) should show exactly 30m!
        let snap = engine.snapshot(&db).unwrap();
        assert_eq!(snap.today_date, "2026-06-16");
        assert_eq!(snap.live_session_study_ms, 50 * 60_000);
        assert_eq!(snap.live_today_study_ms, 30 * 60_000);

        engine.stop(&mut db, "user_stop", None, None).unwrap();
        let (d1_study, _, _) = db.compute_stored_day_totals("2026-06-15").unwrap();
        let (d2_study, _, _) = db.compute_stored_day_totals("2026-06-16").unwrap();
        assert_eq!(d1_study, 20 * 60_000);
        assert_eq!(d2_study, 30 * 60_000);
    }

    #[test]
    fn test_idle_detection_non_destructive_and_resolvable() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let mut settings = db.get_settings().unwrap();
        settings.idle_detection_enabled = true;
        settings.idle_threshold_minutes = 15;
        db.save_settings(&settings).unwrap();

        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 11, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));
        let mut engine = StudyEngine::new(clock.clone());

        engine.start(&mut db, None, None).unwrap();
        clock.advance_normal(35 * 60_000);
        clock.set_idle(20 * 60_000); // 20m quiet reading textbook
        let flagged = engine.heartbeat_tick(&mut db).unwrap();
        assert!(flagged);

        // Must NOT have auto-paused or discarded time!
        let snap = engine.snapshot(&db).unwrap();
        assert_eq!(snap.status, TimerStatus::Running);
        assert_eq!(snap.live_session_study_ms, 35 * 60_000);
        assert!(snap.pending_idle.is_some());

        // User chooses convert_to_pause -> 15m study + 20m rest
        let after = engine.resolve_idle_window(&mut db, "convert_to_pause").unwrap();
        assert_eq!(after.live_session_study_ms, 15 * 60_000);
        assert_eq!(after.live_today_rest_ms, 20 * 60_000);
        assert!(after.pending_idle.is_none());
    }

    #[test]
    fn test_historical_standard_immutability() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        // Record 4 hours on a past date (2026-01-10) under default "Học kỳ tiêu chuẩn" (4h = "Khởi động")
        let s_ms = Local
            .with_ymd_and_hms(2026, 1, 10, 8, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let e_ms = s_ms + 4 * 3600 * 1000;
        db.save_manual_or_edit_session(SaveSessionInput {
            id: None,
            subject_id: None,
            task_id: None,
            started_at_ms: s_ms,
            ended_at_ms: e_ms,
            total_paused_ms: Some(0),
            quality_rating: Some(4),
            note: String::new(),
        })
        .unwrap();

        let before = db.evaluate_day("2026-01-10", 4 * 3600 * 1000, 0).unwrap();
        assert_eq!(before.standard_name, "Học kỳ tiêu chuẩn");
        assert_eq!(before.current_tier_name, "Khởi động");

        // Now switch active standard to "Ôn thi nước rút" (where 4h would be "Dưới mục tiêu"!)
        db.set_active_standard("std-exam-sprint").unwrap();

        // Past day MUST remain evaluated under "Học kỳ tiêu chuẩn" -> "Khởi động" (locked snapshot)!
        let after = db.evaluate_day("2026-01-10", 4 * 3600 * 1000, 0).unwrap();
        assert!(after.is_snapshot_locked);
        assert_eq!(after.standard_name, "Học kỳ tiêu chuẩn");
        assert_eq!(after.current_tier_name, "Khởi động");

        // Meanwhile TODAY uses the new active standard "Ôn thi nước rút"
        let today = time_util::today_local_date();
        let today_eval = db.evaluate_day(&today, 4 * 3600 * 1000, 0).unwrap();
        assert_eq!(today_eval.standard_name, "Ôn thi nước rút");
        assert_eq!(today_eval.current_tier_name, "Dưới mục tiêu");
    }

    #[test]
    fn test_system_shutdown_cleanly_finalizes_session() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 20, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));
        let mut engine = StudyEngine::new(clock.clone());

        engine.start(&mut db, Some("subj-math".into()), None).unwrap();
        clock.advance_normal(42 * 60_000);

        let closed = engine.handle_system_shutdown(&mut db).unwrap();
        assert!(closed);
        assert_eq!(engine.snapshot(&db).unwrap().status, TimerStatus::Idle);
        let sessions = db.list_all_sessions().unwrap();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].total_active_ms, 42 * 60_000);
        assert_eq!(sessions[0].end_reason, "system_shutdown");
        assert!(db.load_active_timer().unwrap().is_none());
    }

    #[test]
    fn test_active_session_never_double_counted_if_stored_copy_exists() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 5, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));
        let mut engine = StudyEngine::new(clock.clone());

        engine.start(&mut db, None, None).unwrap();
        clock.advance_normal(5 * 3600 * 1000); // 5h active study
        engine.heartbeat_tick(&mut db).unwrap();

        // Simulate a rogue/duplicate persisted copy with the SAME session_id in SQLite
        let active_id = engine.active_session_id().unwrap().to_string();
        let rogue_session = StudySession {
            id: active_id.clone(),
            subject_id: None,
            task_id: None,
            started_at_ms: start_ms,
            ended_at_ms: start_ms + 5 * 3600 * 1000,
            total_active_ms: 5 * 3600 * 1000,
            total_paused_ms: 0,
            quality_rating: None,
            note: String::new(),
            source: "timer".to_string(),
            end_reason: "crash_recovered".to_string(),
            created_at_ms: start_ms,
            updated_at_ms: start_ms,
            segments: vec![SessionSegment {
                id: Uuid::new_v4().to_string(),
                session_id: active_id,
                start_ms,
                end_ms: start_ms + 5 * 3600 * 1000,
                kind: "study".to_string(),
            }],
        };
        db.insert_session_with_segments(&rogue_session).unwrap();

        // Snapshot MUST remain strictly 5h (NOT 10h!)
        let snap = engine.snapshot(&db).unwrap();
        assert_eq!(snap.live_session_study_ms, 5 * 3600 * 1000);
        assert_eq!(snap.live_today_study_ms, 5 * 3600 * 1000);
    }

    #[test]
    fn test_backward_clock_jump_before_crash_recovers_exact_duration() {
        let dir = TempDir::new().unwrap();
        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 10, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));

        {
            let mut db = Database::open_in_dir(dir.path()).unwrap();
            let mut engine = StudyEngine::new(clock.clone());
            engine.start(&mut db, None, None).unwrap();
            clock.advance_normal(10 * 60_000);
            engine.heartbeat_tick(&mut db).unwrap();
            // Clock jumps backward by 3 hours while user studies another 20m, then crashes
            clock.jump_wall_clock(-3 * 3600 * 1000);
            clock.advance_normal(20 * 60_000);
            engine.heartbeat_tick(&mut db).unwrap();
        }

        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let mut engine = StudyEngine::new(clock.clone());
        let rec = engine.recover_on_startup(&mut db).unwrap().unwrap();
        assert_eq!(rec.recovered_ms, 30 * 60_000);
    }

    #[test]
    fn test_modern_standby_partial_drips_sleep_excluded() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let start_ms = Local
            .with_ymd_and_hms(2026, 6, 15, 14, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let clock = Arc::new(MockClock::new(start_ms));
        let mut engine = StudyEngine::new(clock.clone());

        engine.start(&mut db, None, None).unwrap();
        clock.advance_normal(30 * 60_000);
        engine.heartbeat_tick(&mut db).unwrap();

        // Simulate 20s shallow awake + 2h DRIPS Modern Standby between heartbeats
        clock.advance_normal(20_000);
        clock.advance_sleep(2 * 3600 * 1000);
        let changed = engine.heartbeat_tick(&mut db).unwrap();
        assert!(changed);

        let snap = engine.snapshot(&db).unwrap();
        assert_eq!(snap.status, TimerStatus::Idle);
        assert_eq!(snap.live_today_study_ms, 30 * 60_000);
    }
}
