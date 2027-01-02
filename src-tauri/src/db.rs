use crate::models::*;
use crate::time_util;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const SCHEMA_VERSION: i32 = 1;

#[derive(Debug, Clone)]
pub struct ActiveTimerRow {
    pub session_id: String,
    pub status: String, // "running" | "paused"
    pub subject_id: Option<String>,
    pub task_id: Option<String>,
    pub session_started_at_ms: i64,
    pub current_segment_start_ms: i64,
    pub accumulated_study_ms: i64,
    pub accumulated_pause_ms: i64,
    pub last_heartbeat_utc_ms: i64,
    pub last_heartbeat_unbiased_100ns: i64,
    pub pending_idle_start_ms: Option<i64>,
    pub pending_idle_detected_ms: Option<i64>,
    pub segments_json: String,
    pub note: String,
}

pub struct Database {
    pub conn: Connection,
    pub data_dir: PathBuf,
    pub db_path: PathBuf,
}

impl Database {
    pub fn open_default() -> Result<Self, String> {
        let data_dir = if let Ok(custom) = std::env::var("AXIOM_DATA_DIR") {
            PathBuf::from(custom)
        } else {
            let base = dirs::data_local_dir()
                .ok_or_else(|| "Không thể xác định thư mục LocalAppData".to_string())?;
            base.join("Axiom")
        };
        Self::open_in_dir(&data_dir)
    }

    pub fn open_in_dir(data_dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(data_dir)
            .map_err(|e| format!("Không thể tạo thư mục dữ liệu: {e}"))?;
        let backups_dir = data_dir.join("backups");
        let _ = fs::create_dir_all(&backups_dir);

        let db_path = data_dir.join("axiom.db");
        let conn = Connection::open(&db_path)
            .map_err(|e| format!("Không thể mở cơ sở dữ liệu SQLite: {e}"))?;

        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|e| format!("Lỗi cấu hình SQLite WAL: {e}"))?;

        let mut db = Self {
            conn,
            data_dir: data_dir.to_path_buf(),
            db_path,
        };
        db.init_schema()?;
        db.seed_defaults_if_empty()?;
        Ok(db)
    }

    fn init_schema(&mut self) -> Result<(), String> {
        self.conn
            .execute_batch(
                "
                CREATE TABLE IF NOT EXISTS meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS subjects (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    color TEXT NOT NULL,
                    weekly_goal_minutes INTEGER,
                    archived INTEGER NOT NULL DEFAULT 0,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    created_at_ms INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS study_sessions (
                    id TEXT PRIMARY KEY,
                    subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
                    task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
                    started_at_ms INTEGER NOT NULL,
                    ended_at_ms INTEGER NOT NULL,
                    total_active_ms INTEGER NOT NULL,
                    total_paused_ms INTEGER NOT NULL DEFAULT 0,
                    quality_rating INTEGER,
                    note TEXT NOT NULL DEFAULT '',
                    source TEXT NOT NULL DEFAULT 'timer',
                    end_reason TEXT NOT NULL DEFAULT 'user_stop',
                    created_at_ms INTEGER NOT NULL,
                    updated_at_ms INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_sessions_range
                    ON study_sessions(started_at_ms, ended_at_ms);

                CREATE TABLE IF NOT EXISTS session_segments (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL REFERENCES study_sessions(id) ON DELETE CASCADE,
                    start_ms INTEGER NOT NULL,
                    end_ms INTEGER NOT NULL,
                    kind TEXT NOT NULL DEFAULT 'study'
                );

                CREATE INDEX IF NOT EXISTS idx_segments_range
                    ON session_segments(start_ms, end_ms);
                CREATE INDEX IF NOT EXISTS idx_segments_session
                    ON session_segments(session_id);

                CREATE TABLE IF NOT EXISTS active_timer_state (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    session_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    subject_id TEXT,
                    task_id TEXT,
                    session_started_at_ms INTEGER NOT NULL,
                    current_segment_start_ms INTEGER NOT NULL,
                    accumulated_study_ms INTEGER NOT NULL,
                    accumulated_pause_ms INTEGER NOT NULL,
                    last_heartbeat_utc_ms INTEGER NOT NULL,
                    last_heartbeat_unbiased_100ns INTEGER NOT NULL,
                    pending_idle_start_ms INTEGER,
                    pending_idle_detected_ms INTEGER,
                    segments_json TEXT NOT NULL DEFAULT '[]',
                    note TEXT NOT NULL DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS evaluation_standards (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    start_date TEXT,
                    end_date TEXT,
                    is_default INTEGER NOT NULL DEFAULT 0,
                    is_active_override INTEGER NOT NULL DEFAULT 0,
                    daily_rest_target_minutes INTEGER,
                    min_quality_for_top_tier INTEGER,
                    created_at_ms INTEGER NOT NULL,
                    updated_at_ms INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS evaluation_tiers (
                    id TEXT PRIMARY KEY,
                    standard_id TEXT NOT NULL REFERENCES evaluation_standards(id) ON DELETE CASCADE,
                    name TEXT NOT NULL,
                    min_minutes INTEGER NOT NULL,
                    color TEXT NOT NULL,
                    sort_order INTEGER NOT NULL,
                    is_target_met INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS tasks (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
                    priority INTEGER NOT NULL DEFAULT 2,
                    status TEXT NOT NULL DEFAULT 'todo',
                    scheduled_date TEXT,
                    due_date TEXT,
                    estimated_minutes INTEGER,
                    recurrence TEXT NOT NULL DEFAULT 'none',
                    completed_at_ms INTEGER,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    created_at_ms INTEGER NOT NULL,
                    updated_at_ms INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_tasks_status_date
                    ON tasks(status, scheduled_date, due_date);

                CREATE TABLE IF NOT EXISTS subtasks (
                    id TEXT PRIMARY KEY,
                    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    completed INTEGER NOT NULL DEFAULT 0,
                    sort_order INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS time_blocks (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    title TEXT NOT NULL,
                    subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
                    task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
                    start_minute INTEGER NOT NULL,
                    end_minute INTEGER NOT NULL,
                    note TEXT NOT NULL DEFAULT '',
                    created_at_ms INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_time_blocks_date
                    ON time_blocks(date, start_minute);

                CREATE TABLE IF NOT EXISTS countdowns (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    target_date TEXT NOT NULL,
                    subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
                    color TEXT NOT NULL DEFAULT '#38BDF8',
                    pinned INTEGER NOT NULL DEFAULT 1,
                    note TEXT NOT NULL DEFAULT '',
                    created_at_ms INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS daily_records (
                    date TEXT PRIMARY KEY,
                    quality_rating INTEGER,
                    energy_level INTEGER,
                    rest_minutes_manual INTEGER NOT NULL DEFAULT 0,
                    daily_note TEXT NOT NULL DEFAULT '',
                    wins TEXT NOT NULL DEFAULT '',
                    improvements TEXT NOT NULL DEFAULT '',
                    locked_standard_snapshot_json TEXT,
                    updated_at_ms INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS weekly_reviews (
                    week_start TEXT PRIMARY KEY,
                    summary_note TEXT NOT NULL DEFAULT '',
                    highlights TEXT NOT NULL DEFAULT '',
                    adjustments TEXT NOT NULL DEFAULT '',
                    satisfaction_rating INTEGER,
                    updated_at_ms INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS system_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts_ms INTEGER NOT NULL,
                    kind TEXT NOT NULL,
                    detail TEXT NOT NULL
                );
                ",
            )
            .map_err(|e| format!("Lỗi khởi tạo schema SQLite: {e}"))?;

        // Safe idempotent schema migrations for existing local databases
        let _ = self
            .conn
            .execute("ALTER TABLE active_timer_state ADD COLUMN note TEXT NOT NULL DEFAULT ''", []);

        // One-time cosmetic palette sync -> cohesive KNY Light-Blue Water spectrum
        // (updates ONLY color hexes, never modifying thresholds, tier names, or historical evaluations)
        let migrated_kny: Option<String> = self
            .conn
            .query_row("SELECT value FROM meta WHERE key = 'palette_kny_blue_v2'", [], |r| r.get(0))
            .optional()
            .unwrap_or(None);
        if migrated_kny.is_none() {
            let swaps = [
                ("#717580", "#94A8BE"),
                ("#94A3B8", "#94A8BE"),
                ("#D49B4B", "#7DD3FC"),
                ("#5B9E87", "#38BDF8"),
                ("#5A94D6", "#0EA5E9"),
                ("#E5A94C", "#0284C7"),
                ("#F0B452", "#38BDF8"),
                ("#F2B857", "#38BDF8"),
                ("#B87314", "#0EA5E9"),
                ("#D47D59", "#60A5FA"),
                ("#8EA86B", "#2DD4BF"),
                ("#B87E9C", "#818CF8"),
            ];
            for (old_c, new_c) in swaps {
                let _ = self.conn.execute(
                    "UPDATE evaluation_tiers SET color = ?1 WHERE UPPER(color) = UPPER(?2)",
                    params![new_c, old_c],
                );
                let _ = self.conn.execute(
                    "UPDATE subjects SET color = ?1 WHERE UPPER(color) = UPPER(?2)",
                    params![new_c, old_c],
                );
                let _ = self.conn.execute(
                    "UPDATE countdowns SET color = ?1 WHERE UPPER(color) = UPPER(?2)",
                    params![new_c, old_c],
                );
                // Also sync cosmetic tier color hexes inside frozen daily snapshots so past 7-day / heatmap bars match seamlessly
                let _ = self.conn.execute(
                    "UPDATE daily_records SET locked_standard_snapshot_json = REPLACE(locked_standard_snapshot_json, ?1, ?2)
                     WHERE locked_standard_snapshot_json IS NOT NULL AND locked_standard_snapshot_json LIKE '%' || ?1 || '%'",
                    params![old_c, new_c],
                );
            }
            let _ = self.conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES ('palette_kny_blue_v2', '1')",
                [],
            );
        }

        // One-time default enablement for launch-on-Windows-startup (opens visibly on boot)
        let migrated_autostart: Option<String> = self
            .conn
            .query_row("SELECT value FROM meta WHERE key = 'autostart_default_v1'", [], |r| r.get(0))
            .optional()
            .unwrap_or(None);
        if migrated_autostart.is_none() {
            if let Ok(mut cfg) = self.get_settings() {
                cfg.autostart_enabled = true;
                cfg.autostart_minimized = false;
                cfg.dragon_companion_enabled = false;
                let _ = self.save_settings(&cfg);
            }
            let _ = self.conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES ('autostart_default_v1', '1')",
                [],
            );
        }

        self.conn
            .execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?1)",
                params![SCHEMA_VERSION.to_string()],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn seed_defaults_if_empty(&mut self) -> Result<(), String> {
        let seeded: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM meta WHERE key = 'seeded_v1'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if seeded.is_some() {
            return Ok(());
        }

        let now = time_util::now_utc_ms();

        // Starter subjects (KNY Water-Breathing serene sky/mist/wisteria palette)
        let starter_subjects = [
            ("subj-math", "Toán & Tư duy định lượng", "#38BDF8", Some(600i64), 0i64),
            ("subj-cs", "Khoa học Máy tính", "#0EA5E9", Some(600i64), 1i64),
            ("subj-lang", "Ngoại ngữ & Đọc học thuật", "#2DD4BF", Some(300i64), 2i64),
            ("subj-research", "Nghiên cứu & Dự án", "#818CF8", Some(420i64), 3i64),
        ];

        for (id, name, color, goal, order) in starter_subjects {
            self.conn
                .execute(
                    "INSERT OR IGNORE INTO subjects (id, name, color, weekly_goal_minutes, archived, sort_order, created_at_ms)
                     VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)",
                    params![id, name, color, goal, order, now],
                )
                .map_err(|e| e.to_string())?;
        }

        // Standard 1: Default semester template
        let std_sem = "std-semester";
        self.conn
            .execute(
                "INSERT OR IGNORE INTO evaluation_standards
                 (id, name, description, start_date, end_date, is_default, is_active_override, daily_rest_target_minutes, min_quality_for_top_tier, created_at_ms, updated_at_ms)
                 VALUES (?1, ?2, ?3, NULL, NULL, 1, 0, 90, NULL, ?4, ?4)",
                params![
                    std_sem,
                    "Học kỳ tiêu chuẩn",
                    "Nhịp học bền vững cho giai đoạn học kỳ thông thường (tùy chỉnh hoàn toàn theo cá nhân).",
                    now
                ],
            )
            .map_err(|e| e.to_string())?;

        let sem_tiers = [
            ("tier-sem-0", "Dưới mục tiêu", 0i64, "#94A8BE", 0i64, 0i32),
            ("tier-sem-1", "Khởi động", 180i64, "#7DD3FC", 1i64, 0i32),
            ("tier-sem-2", "Ổn định", 360i64, "#38BDF8", 2i64, 1i32),
            ("tier-sem-3", "Tốt", 480i64, "#0EA5E9", 3i64, 1i32),
            ("tier-sem-4", "Xuất sắc", 600i64, "#0284C7", 4i64, 1i32),
        ];
        for (tid, name, mins, color, order, met) in sem_tiers {
            self.conn
                .execute(
                    "INSERT OR IGNORE INTO evaluation_tiers (id, standard_id, name, min_minutes, color, sort_order, is_target_met)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![tid, std_sem, name, mins, color, order, met],
                )
                .map_err(|e| e.to_string())?;
        }

        // Standard 2: High-intensity exam sprint template (user's example)
        let std_sprint = "std-exam-sprint";
        self.conn
            .execute(
                "INSERT OR IGNORE INTO evaluation_standards
                 (id, name, description, start_date, end_date, is_default, is_active_override, daily_rest_target_minutes, min_quality_for_top_tier, created_at_ms, updated_at_ms)
                 VALUES (?1, ?2, ?3, NULL, NULL, 0, 0, 60, NULL, ?4, ?4)",
                params![
                    std_sprint,
                    "Ôn thi nước rút",
                    "Mẫu tiêu chuẩn cường độ cao cá nhân cho giai đoạn ôn thi hoặc luyện đội tuyển.",
                    now
                ],
            )
            .map_err(|e| e.to_string())?;

        let sprint_tiers = [
            ("tier-sp-0", "Dưới mục tiêu", 0i64, "#94A8BE", 0i64, 0i32),
            ("tier-sp-1", "Tạm chấp nhận", 480i64, "#7DD3FC", 1i64, 1i32),
            ("tier-sp-2", "Ổn", 720i64, "#38BDF8", 2i64, 1i32),
            ("tier-sp-3", "Tốt", 840i64, "#0EA5E9", 3i64, 1i32),
            ("tier-sp-4", "Rất tốt", 960i64, "#0284C7", 4i64, 1i32),
        ];
        for (tid, name, mins, color, order, met) in sprint_tiers {
            self.conn
                .execute(
                    "INSERT OR IGNORE INTO evaluation_tiers (id, standard_id, name, min_minutes, color, sort_order, is_target_met)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![tid, std_sprint, name, mins, color, order, met],
                )
                .map_err(|e| e.to_string())?;
        }

        // Persist default settings
        self.save_settings(&AppSettings::default())?;

        self.conn
            .execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded_v1', '1')",
                [],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn log_system_event(&self, kind: &str, detail: &str) {
        let now = time_util::now_utc_ms();
        let _ = self.conn.execute(
            "INSERT INTO system_logs (ts_ms, kind, detail) VALUES (?1, ?2, ?3)",
            params![now, kind, detail],
        );
        // Keep last 500 log entries
        let _ = self.conn.execute(
            "DELETE FROM system_logs WHERE id NOT IN (SELECT id FROM system_logs ORDER BY id DESC LIMIT 500)",
            [],
        );
    }

    pub fn list_system_logs(&self, limit: i64) -> Result<Vec<SystemLogEntry>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, ts_ms, kind, detail FROM system_logs ORDER BY id DESC LIMIT ?1")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit], |r| {
                Ok(SystemLogEntry {
                    id: r.get(0)?,
                    ts_ms: r.get(1)?,
                    kind: r.get(2)?,
                    detail: r.get(3)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    // ========================================================================
    // ACTIVE TIMER CHECKPOINT
    // ========================================================================

    pub fn load_active_timer(&self) -> Result<Option<ActiveTimerRow>, String> {
        self.conn
            .query_row(
                "SELECT session_id, status, subject_id, task_id, session_started_at_ms,
                        current_segment_start_ms, accumulated_study_ms, accumulated_pause_ms,
                        last_heartbeat_utc_ms, last_heartbeat_unbiased_100ns,
                        pending_idle_start_ms, pending_idle_detected_ms, segments_json,
                        COALESCE(note, '')
                 FROM active_timer_state WHERE id = 1",
                [],
                |r| {
                    Ok(ActiveTimerRow {
                        session_id: r.get(0)?,
                        status: r.get(1)?,
                        subject_id: r.get(2)?,
                        task_id: r.get(3)?,
                        session_started_at_ms: r.get(4)?,
                        current_segment_start_ms: r.get(5)?,
                        accumulated_study_ms: r.get(6)?,
                        accumulated_pause_ms: r.get(7)?,
                        last_heartbeat_utc_ms: r.get(8)?,
                        last_heartbeat_unbiased_100ns: r.get(9)?,
                        pending_idle_start_ms: r.get(10)?,
                        pending_idle_detected_ms: r.get(11)?,
                        segments_json: r.get(12)?,
                        note: r.get(13)?,
                    })
                },
            )
            .optional()
            .map_err(|e| e.to_string())
    }

    pub fn save_active_timer(&self, row: &ActiveTimerRow) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT OR REPLACE INTO active_timer_state
                 (id, session_id, status, subject_id, task_id, session_started_at_ms,
                  current_segment_start_ms, accumulated_study_ms, accumulated_pause_ms,
                  last_heartbeat_utc_ms, last_heartbeat_unbiased_100ns,
                  pending_idle_start_ms, pending_idle_detected_ms, segments_json, note)
                 VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                params![
                    row.session_id,
                    row.status,
                    row.subject_id,
                    row.task_id,
                    row.session_started_at_ms,
                    row.current_segment_start_ms,
                    row.accumulated_study_ms,
                    row.accumulated_pause_ms,
                    row.last_heartbeat_utc_ms,
                    row.last_heartbeat_unbiased_100ns,
                    row.pending_idle_start_ms,
                    row.pending_idle_detected_ms,
                    row.segments_json,
                    row.note,
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_active_timer(&self) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM active_timer_state WHERE id = 1", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ========================================================================
    // SUBJECTS
    // ========================================================================

    pub fn list_subjects(&self, include_archived: bool) -> Result<Vec<Subject>, String> {
        let sql = if include_archived {
            "SELECT id, name, color, weekly_goal_minutes, archived, sort_order, created_at_ms
             FROM subjects ORDER BY archived ASC, sort_order ASC, created_at_ms ASC"
        } else {
            "SELECT id, name, color, weekly_goal_minutes, archived, sort_order, created_at_ms
             FROM subjects WHERE archived = 0 ORDER BY sort_order ASC, created_at_ms ASC"
        };
        let mut stmt = self.conn.prepare(sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Subject {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    color: r.get(2)?,
                    weekly_goal_minutes: r.get(3)?,
                    archived: r.get::<_, i32>(4)? != 0,
                    sort_order: r.get(5)?,
                    created_at_ms: r.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn create_subject(&self, input: CreateSubjectInput) -> Result<Subject, String> {
        let name = input.name.trim().to_string();
        if name.is_empty() {
            return Err("Tên môn học không được để trống".to_string());
        }
        let id = Uuid::new_v4().to_string();
        let now = time_util::now_utc_ms();
        let next_order: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order) + 1, 0) FROM subjects",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);

        self.conn
            .execute(
                "INSERT INTO subjects (id, name, color, weekly_goal_minutes, archived, sort_order, created_at_ms)
                 VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)",
                params![id, name, input.color, input.weekly_goal_minutes, next_order, now],
            )
            .map_err(|e| e.to_string())?;

        Ok(Subject {
            id,
            name,
            color: input.color,
            weekly_goal_minutes: input.weekly_goal_minutes,
            archived: false,
            sort_order: next_order,
            created_at_ms: now,
        })
    }

    pub fn update_subject(&self, input: UpdateSubjectInput) -> Result<Subject, String> {
        let name = input.name.trim().to_string();
        if name.is_empty() {
            return Err("Tên môn học không được để trống".to_string());
        }
        self.conn
            .execute(
                "UPDATE subjects SET name = ?1, color = ?2, weekly_goal_minutes = ?3, archived = ?4 WHERE id = ?5",
                params![name, input.color, input.weekly_goal_minutes, if input.archived { 1 } else { 0 }, input.id],
            )
            .map_err(|e| e.to_string())?;
        self.conn
            .query_row(
                "SELECT id, name, color, weekly_goal_minutes, archived, sort_order, created_at_ms FROM subjects WHERE id = ?1",
                params![input.id],
                |r| {
                    Ok(Subject {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        color: r.get(2)?,
                        weekly_goal_minutes: r.get(3)?,
                        archived: r.get::<_, i32>(4)? != 0,
                        sort_order: r.get(5)?,
                        created_at_ms: r.get(6)?,
                    })
                },
            )
            .map_err(|e| e.to_string())
    }

    pub fn delete_subject(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM subjects WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ========================================================================
    // STUDY SESSIONS & SEGMENTS
    // ========================================================================

    pub fn insert_session_with_segments(&mut self, session: &StudySession) -> Result<(), String> {
        let tx = self.conn.transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT OR REPLACE INTO study_sessions
             (id, subject_id, task_id, started_at_ms, ended_at_ms, total_active_ms, total_paused_ms,
              quality_rating, note, source, end_reason, created_at_ms, updated_at_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                session.id,
                session.subject_id,
                session.task_id,
                session.started_at_ms,
                session.ended_at_ms,
                session.total_active_ms,
                session.total_paused_ms,
                session.quality_rating,
                session.note,
                session.source,
                session.end_reason,
                session.created_at_ms,
                session.updated_at_ms,
            ],
        )
        .map_err(|e| e.to_string())?;

        tx.execute(
            "DELETE FROM session_segments WHERE session_id = ?1",
            params![session.id],
        )
        .map_err(|e| e.to_string())?;

        for seg in &session.segments {
            if seg.end_ms > seg.start_ms {
                tx.execute(
                    "INSERT INTO session_segments (id, session_id, start_ms, end_ms, kind)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![seg.id, session.id, seg.start_ms, seg.end_ms, seg.kind],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn save_manual_or_edit_session(&mut self, input: SaveSessionInput) -> Result<StudySession, String> {
        if input.ended_at_ms <= input.started_at_ms {
            return Err("Thời điểm kết thúc phải lớn hơn thời điểm bắt đầu".to_string());
        }
        let span_ms = input.ended_at_ms - input.started_at_ms;
        let paused_ms = input.total_paused_ms.unwrap_or(0).clamp(0, span_ms - 1000);
        let active_ms = (span_ms - paused_ms).max(1000);
        let now = time_util::now_utc_ms();

        let (id, source, end_reason, created_at_ms) = if let Some(existing_id) = input.id {
            let existing: Option<(String, String, i64)> = self
                .conn
                .query_row(
                    "SELECT source, end_reason, created_at_ms FROM study_sessions WHERE id = ?1",
                    params![existing_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            match existing {
                Some((s, er, c)) => (existing_id, s, er, c),
                None => (existing_id, "manual".to_string(), "manual".to_string(), now),
            }
        } else {
            (
                Uuid::new_v4().to_string(),
                "manual".to_string(),
                "manual".to_string(),
                now,
            )
        };

        let mut segments = Vec::new();
        if paused_ms > 0 {
            let study_end = input.started_at_ms + active_ms;
            segments.push(SessionSegment {
                id: Uuid::new_v4().to_string(),
                session_id: id.clone(),
                start_ms: input.started_at_ms,
                end_ms: study_end,
                kind: "study".to_string(),
            });
            segments.push(SessionSegment {
                id: Uuid::new_v4().to_string(),
                session_id: id.clone(),
                start_ms: study_end,
                end_ms: input.ended_at_ms,
                kind: "pause".to_string(),
            });
        } else {
            segments.push(SessionSegment {
                id: Uuid::new_v4().to_string(),
                session_id: id.clone(),
                start_ms: input.started_at_ms,
                end_ms: input.ended_at_ms,
                kind: "study".to_string(),
            });
        }

        let session = StudySession {
            id,
            subject_id: input.subject_id,
            task_id: input.task_id,
            started_at_ms: input.started_at_ms,
            ended_at_ms: input.ended_at_ms,
            total_active_ms: active_ms,
            total_paused_ms: paused_ms,
            quality_rating: input.quality_rating,
            note: input.note,
            source,
            end_reason,
            created_at_ms,
            updated_at_ms: now,
            segments,
        };
        self.insert_session_with_segments(&session)?;
        Ok(session)
    }

    pub fn delete_session(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM study_sessions WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_sessions_in_ms_range(
        &self,
        range_start_ms: i64,
        range_end_ms: i64,
        subject_id: Option<&str>,
    ) -> Result<Vec<StudySession>, String> {
        let mut sessions = Vec::new();
        let sql = if subject_id.is_some() {
            "SELECT id, subject_id, task_id, started_at_ms, ended_at_ms, total_active_ms, total_paused_ms,
                    quality_rating, note, source, end_reason, created_at_ms, updated_at_ms
             FROM study_sessions
             WHERE ended_at_ms > ?1 AND started_at_ms < ?2 AND subject_id = ?3
             ORDER BY started_at_ms DESC"
        } else {
            "SELECT id, subject_id, task_id, started_at_ms, ended_at_ms, total_active_ms, total_paused_ms,
                    quality_rating, note, source, end_reason, created_at_ms, updated_at_ms
             FROM study_sessions
             WHERE ended_at_ms > ?1 AND started_at_ms < ?2
             ORDER BY started_at_ms DESC"
        };

        let mut stmt = self.conn.prepare(sql).map_err(|e| e.to_string())?;
        let map_row = |r: &rusqlite::Row<'_>| {
            Ok(StudySession {
                id: r.get(0)?,
                subject_id: r.get(1)?,
                task_id: r.get(2)?,
                started_at_ms: r.get(3)?,
                ended_at_ms: r.get(4)?,
                total_active_ms: r.get(5)?,
                total_paused_ms: r.get(6)?,
                quality_rating: r.get(7)?,
                note: r.get(8)?,
                source: r.get(9)?,
                end_reason: r.get(10)?,
                created_at_ms: r.get(11)?,
                updated_at_ms: r.get(12)?,
                segments: Vec::new(),
            })
        };

        let rows = if let Some(sid) = subject_id {
            stmt.query_map(params![range_start_ms, range_end_ms, sid], map_row)
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        } else {
            stmt.query_map(params![range_start_ms, range_end_ms], map_row)
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        };

        for mut s in rows {
            s.segments = self.list_segments_for_session(&s.id)?;
            sessions.push(s);
        }
        Ok(sessions)
    }

    pub fn list_all_sessions(&self) -> Result<Vec<StudySession>, String> {
        self.list_sessions_in_ms_range(0, i64::MAX / 2, None)
    }

    pub fn list_segments_for_session(&self, session_id: &str) -> Result<Vec<SessionSegment>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, session_id, start_ms, end_ms, kind
                 FROM session_segments WHERE session_id = ?1 ORDER BY start_ms ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![session_id], |r| {
                Ok(SessionSegment {
                    id: r.get(0)?,
                    session_id: r.get(1)?,
                    start_ms: r.get(2)?,
                    end_ms: r.get(3)?,
                    kind: r.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    /// Computes exact (study_ms, pause_ms, session_ids) overlapping a specific local date YYYY-MM-DD
    /// by clipping every stored segment against that day's exact midnight bounds.
    pub fn compute_stored_day_totals(&self, date_str: &str) -> Result<(i64, i64, usize), String> {
        self.compute_stored_day_totals_excluding(date_str, None)
    }

    /// Same as `compute_stored_day_totals`, but explicitly excludes an active in-memory `session_id`
    /// so a live running session can NEVER be double-counted against any stored copy in SQLite.
    pub fn compute_stored_day_totals_excluding(
        &self,
        date_str: &str,
        exclude_session_id: Option<&str>,
    ) -> Result<(i64, i64, usize), String> {
        let Some((day_start, day_end)) = time_util::local_day_bounds_ms(date_str) else {
            return Ok((0, 0, 0));
        };

        let mut study_ms = 0i64;
        let mut pause_ms = 0i64;
        let mut sessions = HashSet::new();

        let map_row = |r: &rusqlite::Row<'_>| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
            ))
        };

        let collected: Vec<(String, i64, i64, String)> = if let Some(excl) = exclude_session_id {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT session_id, start_ms, end_ms, kind
                     FROM session_segments
                     WHERE end_ms > ?1 AND start_ms < ?2 AND session_id != ?3",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![day_start, day_end, excl], map_row)
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?;
            rows
        } else {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT session_id, start_ms, end_ms, kind
                     FROM session_segments
                     WHERE end_ms > ?1 AND start_ms < ?2",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![day_start, day_end], map_row)
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?;
            rows
        };

        for (sid, s, e, kind) in collected {
            let ov = time_util::overlap_ms(s, e, day_start, day_end);
            if ov > 0 {
                if kind == "study" {
                    study_ms += ov;
                    sessions.insert(sid);
                } else if kind == "pause" {
                    pause_ms += ov;
                }
            }
        }

        // Also include manual rest logged in daily_records
        let manual_rest_min: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(rest_minutes_manual, 0) FROM daily_records WHERE date = ?1",
                params![date_str],
                |r| r.get(0),
            )
            .unwrap_or(0);
        pause_ms += manual_rest_min * 60_000;

        Ok((study_ms, pause_ms, sessions.len()))
    }

    pub fn list_sessions_for_date(&self, date_str: &str) -> Result<Vec<StudySession>, String> {
        let Some((day_start, day_end)) = time_util::local_day_bounds_ms(date_str) else {
            return Ok(Vec::new());
        };
        self.list_sessions_in_ms_range(day_start, day_end, None)
    }

    // ========================================================================
    // EVALUATION STANDARDS & IMMUTABLE HISTORICAL SNAPSHOTS
    // ========================================================================

    pub fn list_evaluation_standards(&self) -> Result<Vec<EvaluationStandard>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, name, description, start_date, end_date, is_default, is_active_override,
                        daily_rest_target_minutes, min_quality_for_top_tier, created_at_ms, updated_at_ms
                 FROM evaluation_standards
                 ORDER BY is_active_override DESC, is_default DESC, created_at_ms ASC",
            )
            .map_err(|e| e.to_string())?;
        let mut standards = stmt
            .query_map([], |r| {
                Ok(EvaluationStandard {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    description: r.get(2)?,
                    start_date: r.get(3)?,
                    end_date: r.get(4)?,
                    is_default: r.get::<_, i32>(5)? != 0,
                    is_active_override: r.get::<_, i32>(6)? != 0,
                    daily_rest_target_minutes: r.get(7)?,
                    min_quality_for_top_tier: r.get(8)?,
                    tiers: Vec::new(),
                    created_at_ms: r.get(9)?,
                    updated_at_ms: r.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;

        for std in &mut standards {
            std.tiers = self.list_tiers_for_standard(&std.id)?;
        }
        Ok(standards)
    }

    fn list_tiers_for_standard(&self, standard_id: &str) -> Result<Vec<EvaluationTier>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, standard_id, name, min_minutes, color, sort_order, is_target_met
                 FROM evaluation_tiers WHERE standard_id = ?1
                 ORDER BY min_minutes ASC, sort_order ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![standard_id], |r| {
                Ok(EvaluationTier {
                    id: r.get(0)?,
                    standard_id: r.get(1)?,
                    name: r.get(2)?,
                    min_minutes: r.get(3)?,
                    color: r.get(4)?,
                    sort_order: r.get(5)?,
                    is_target_met: r.get::<_, i32>(6)? != 0,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    /// Resolves which standard applies to a given date (without looking at locked snapshots):
    /// Priority:
    /// 1) Date-bounded standard whose [start_date, end_date] contains `date` (prefer most specific / recently updated)
    /// 2) Active override standard (for today / future / open-ended phases)
    /// 3) Default standard
    /// 4) First available standard
    pub fn resolve_live_standard_for_date(&self, date: &str) -> Result<EvaluationStandard, String> {
        let all = self.list_evaluation_standards()?;
        if all.is_empty() {
            return Err("Chưa có bộ tiêu chuẩn đánh giá nào".to_string());
        }

        // 1) Explicit date range match
        let mut date_matches: Vec<&EvaluationStandard> = all
            .iter()
            .filter(|s| match (&s.start_date, &s.end_date) {
                (Some(sd), Some(ed)) => date >= sd.as_str() && date <= ed.as_str(),
                (Some(sd), None) => date >= sd.as_str(),
                (None, Some(ed)) => date <= ed.as_str(),
                (None, None) => false,
            })
            .collect();
        date_matches.sort_by_key(|s| std::cmp::Reverse(s.updated_at_ms));
        if let Some(m) = date_matches.first() {
            return Ok((*m).clone());
        }

        // 2) Active override
        if let Some(ov) = all.iter().find(|s| s.is_active_override) {
            return Ok(ov.clone());
        }

        // 3) Default
        if let Some(def) = all.iter().find(|s| s.is_default) {
            return Ok(def.clone());
        }

        Ok(all[0].clone())
    }

    /// Freezes snapshots on all historical dates (date < today) that have study data or daily records
    /// and don't already have a locked snapshot. Called automatically before mutating/deleting any standard
    /// AND on startup/day rollover!
    pub fn freeze_historical_standard_snapshots(&mut self, today: &str) -> Result<usize, String> {
        // Collect all distinct historical dates from session_segments and daily_records
        let mut dates: HashSet<String> = HashSet::new();
        {
            let mut stmt = self
                .conn
                .prepare("SELECT date FROM daily_records WHERE date < ?1 AND locked_standard_snapshot_json IS NULL")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![today], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                dates.insert(r);
            }
        }
        {
            let mut stmt = self
                .conn
                .prepare("SELECT start_ms, end_ms FROM session_segments WHERE kind = 'study'")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                for (d, _, _) in time_util::split_interval_by_local_day(r.0, r.1) {
                    if d.as_str() < today {
                        dates.insert(d);
                    }
                }
            }
        }

        let now = time_util::now_utc_ms();
        let mut frozen = 0usize;
        for d in dates {
            let already_locked: Option<Option<String>> = self
                .conn
                .query_row(
                    "SELECT locked_standard_snapshot_json FROM daily_records WHERE date = ?1",
                    params![d],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if matches!(already_locked, Some(Some(_))) {
                continue;
            }
            if let Ok(std) = self.resolve_live_standard_for_date(&d) {
                let snap = StandardSnapshot {
                    standard_id: std.id,
                    standard_name: std.name,
                    daily_rest_target_minutes: std.daily_rest_target_minutes,
                    min_quality_for_top_tier: std.min_quality_for_top_tier,
                    tiers: std.tiers,
                    locked_at_ms: now,
                };
                let json = serde_json::to_string(&snap).map_err(|e| e.to_string())?;
                self.conn
                    .execute(
                        "INSERT INTO daily_records (date, locked_standard_snapshot_json, updated_at_ms)
                         VALUES (?1, ?2, ?3)
                         ON CONFLICT(date) DO UPDATE SET
                             locked_standard_snapshot_json = COALESCE(daily_records.locked_standard_snapshot_json, excluded.locked_standard_snapshot_json),
                             updated_at_ms = excluded.updated_at_ms",
                        params![d, json, now],
                    )
                    .map_err(|e| e.to_string())?;
                frozen += 1;
            }
        }
        Ok(frozen)
    }

    pub fn save_evaluation_standard(
        &mut self,
        input: SaveStandardInput,
    ) -> Result<EvaluationStandard, String> {
        let name = input.name.trim().to_string();
        if name.is_empty() {
            return Err("Tên bộ tiêu chuẩn không được để trống".to_string());
        }
        if input.tiers.is_empty() {
            return Err("Cần ít nhất 1 mức đánh giá".to_string());
        }
        if let (Some(sd), Some(ed)) = (&input.start_date, &input.end_date) {
            if !sd.is_empty() && !ed.is_empty() && sd > ed {
                return Err("Ngày bắt đầu không được lớn hơn ngày kết thúc".to_string());
            }
        }

        // CRITICAL: Freeze all past days' evaluations BEFORE modifying standards so history is never corrupted!
        let today = time_util::today_local_date();
        let _ = self.freeze_historical_standard_snapshots(&today);

        let now = time_util::now_utc_ms();
        let id = input.id.unwrap_or_else(|| Uuid::new_v4().to_string());
        let start_date = input.start_date.filter(|s| !s.trim().is_empty());
        let end_date = input.end_date.filter(|s| !s.trim().is_empty());

        let mut sorted_tiers = input.tiers;
        sorted_tiers.sort_by_key(|t| t.min_minutes);

        let tx = self.conn.transaction().map_err(|e| e.to_string())?;
        if input.is_default {
            tx.execute("UPDATE evaluation_standards SET is_default = 0", [])
                .map_err(|e| e.to_string())?;
        }
        if input.is_active_override {
            tx.execute("UPDATE evaluation_standards SET is_active_override = 0", [])
                .map_err(|e| e.to_string())?;
        }

        let created_at: i64 = tx
            .query_row(
                "SELECT created_at_ms FROM evaluation_standards WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .unwrap_or(now);

        tx.execute(
            "INSERT OR REPLACE INTO evaluation_standards
             (id, name, description, start_date, end_date, is_default, is_active_override,
              daily_rest_target_minutes, min_quality_for_top_tier, created_at_ms, updated_at_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                id,
                name,
                input.description,
                start_date,
                end_date,
                if input.is_default { 1 } else { 0 },
                if input.is_active_override { 1 } else { 0 },
                input.daily_rest_target_minutes,
                input.min_quality_for_top_tier,
                created_at,
                now
            ],
        )
        .map_err(|e| e.to_string())?;

        tx.execute(
            "DELETE FROM evaluation_tiers WHERE standard_id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;

        for (idx, t) in sorted_tiers.iter().enumerate() {
            let tid = t.id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());
            tx.execute(
                "INSERT INTO evaluation_tiers (id, standard_id, name, min_minutes, color, sort_order, is_target_met)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    tid,
                    id,
                    t.name.trim(),
                    t.min_minutes.max(0),
                    t.color,
                    idx as i64,
                    if t.is_target_met { 1 } else { 0 }
                ],
            )
            .map_err(|e| e.to_string())?;
        }

        tx.commit().map_err(|e| e.to_string())?;
        self.log_system_event("standard_saved", &format!("Lưu tiêu chuẩn: {name}"));

        self.list_evaluation_standards()?
            .into_iter()
            .find(|s| s.id == id)
            .ok_or_else(|| "Không tìm thấy tiêu chuẩn vừa lưu".to_string())
    }

    pub fn set_active_standard(&mut self, id: &str) -> Result<(), String> {
        let today = time_util::today_local_date();
        let _ = self.freeze_historical_standard_snapshots(&today);
        let tx = self.conn.transaction().map_err(|e| e.to_string())?;
        tx.execute("UPDATE evaluation_standards SET is_active_override = 0", [])
            .map_err(|e| e.to_string())?;
        tx.execute(
            "UPDATE evaluation_standards SET is_active_override = 1, updated_at_ms = ?1 WHERE id = ?2",
            params![time_util::now_utc_ms(), id],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        self.log_system_event("standard_activated", &format!("Kích hoạt tiêu chuẩn: {id}"));
        Ok(())
    }

    pub fn delete_evaluation_standard(&mut self, id: &str) -> Result<(), String> {
        let count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM evaluation_standards", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        if count <= 1 {
            return Err("Cần giữ lại ít nhất một bộ tiêu chuẩn đánh giá".to_string());
        }
        let today = time_util::today_local_date();
        let _ = self.freeze_historical_standard_snapshots(&today);
        self.conn
            .execute("DELETE FROM evaluation_standards WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        // Ensure a default exists
        let has_default: i64 = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM evaluation_standards WHERE is_default = 1",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if has_default == 0 {
            let _ = self.conn.execute(
                "UPDATE evaluation_standards SET is_default = 1 WHERE id = (SELECT id FROM evaluation_standards ORDER BY created_at_ms ASC LIMIT 1)",
                [],
            );
        }
        Ok(())
    }

    pub fn evaluate_day(
        &self,
        date: &str,
        study_ms: i64,
        rest_ms: i64,
    ) -> Result<DayEvaluationResult, String> {
        let daily = self.get_daily_record(date)?;
        let (standard_id, standard_name, min_quality_for_top_tier, tiers, is_snapshot_locked) =
            if let Some(snap) = daily.locked_standard_snapshot {
                (
                    snap.standard_id,
                    snap.standard_name,
                    snap.min_quality_for_top_tier,
                    snap.tiers,
                    true,
                )
            } else {
                let std = self.resolve_live_standard_for_date(date)?;
                (
                    std.id,
                    std.name,
                    std.min_quality_for_top_tier,
                    std.tiers,
                    false,
                )
            };

        let mut sorted_tiers = tiers;
        sorted_tiers.sort_by_key(|t| t.min_minutes);
        if sorted_tiers.is_empty() || sorted_tiers[0].min_minutes > 0 {
            sorted_tiers.insert(
                0,
                EvaluationTier {
                    id: "virtual-below-threshold".to_string(),
                    standard_id: standard_id.clone(),
                    name: "Dưới ngưỡng".to_string(),
                    min_minutes: 0,
                    color: "#94A8BE".to_string(),
                    sort_order: -1,
                    is_target_met: false,
                },
            );
        }

        let study_minutes_exact = study_ms as f64 / 60_000.0;
        let mut matched_idx = 0usize;
        for (idx, t) in sorted_tiers.iter().enumerate() {
            if study_minutes_exact >= t.min_minutes as f64 {
                matched_idx = idx;
            }
        }

        // Optional additional quality condition for top tier
        let mut quality_condition_blocked = false;
        if let Some(min_q) = min_quality_for_top_tier {
            if matched_idx == sorted_tiers.len() - 1 && sorted_tiers.len() > 1 {
                let ok = daily.quality_rating.map(|q| q >= min_q).unwrap_or(false);
                if !ok {
                    matched_idx -= 1;
                    quality_condition_blocked = true;
                }
            }
        }

        let current_tier = &sorted_tiers[matched_idx];
        let next_tier = sorted_tiers.get(matched_idx + 1);
        let remaining_to_next_ms = next_tier.map(|nt| {
            let needed_ms = nt.min_minutes * 60_000;
            (needed_ms - study_ms).max(0)
        });

        let target_min_minutes = sorted_tiers
            .iter()
            .find(|t| t.is_target_met)
            .map(|t| t.min_minutes);

        let max_tier_ms = sorted_tiers
            .last()
            .map(|t| (t.min_minutes.max(1)) * 60_000)
            .unwrap_or(360 * 60_000);
        let progress_ratio = (study_ms as f64 / max_tier_ms as f64).clamp(0.0, 1.0);

        Ok(DayEvaluationResult {
            date: date.to_string(),
            study_ms,
            rest_ms,
            standard_id,
            standard_name,
            is_snapshot_locked,
            current_tier_name: current_tier.name.clone(),
            current_tier_color: current_tier.color.clone(),
            current_tier_index: matched_idx,
            is_target_met: current_tier.is_target_met,
            next_tier_name: next_tier.map(|t| t.name.clone()),
            next_tier_min_minutes: next_tier.map(|t| t.min_minutes),
            remaining_to_next_ms,
            target_min_minutes,
            progress_ratio,
            quality_rating: daily.quality_rating,
            energy_level: daily.energy_level,
            quality_condition_blocked,
            tiers: sorted_tiers,
        })
    }

    // ========================================================================
    // TASKS & SUBTASKS
    // ========================================================================

    pub fn list_tasks(&self) -> Result<Vec<Task>, String> {
        // Compute actual minutes logged against each task from study_sessions
        let mut actual_map: HashMap<String, i64> = HashMap::new();
        {
            let mut stmt = self
                .conn
                .prepare("SELECT task_id, SUM(total_active_ms) FROM study_sessions WHERE task_id IS NOT NULL GROUP BY task_id")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                actual_map.insert(r.0, r.1 / 60_000);
            }
        }

        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, title, description, subject_id, priority, status, scheduled_date, due_date,
                        estimated_minutes, recurrence, completed_at_ms, sort_order, created_at_ms, updated_at_ms
                 FROM tasks
                 ORDER BY CASE status WHEN 'done' THEN 1 ELSE 0 END ASC,
                          priority DESC,
                          COALESCE(due_date, scheduled_date, '9999-99-99') ASC,
                          sort_order ASC,
                          created_at_ms DESC",
            )
            .map_err(|e| e.to_string())?;

        let mut tasks = stmt
            .query_map([], |r| {
                let id: String = r.get(0)?;
                Ok(Task {
                    id: id.clone(),
                    title: r.get(1)?,
                    description: r.get(2)?,
                    subject_id: r.get(3)?,
                    priority: r.get(4)?,
                    status: r.get(5)?,
                    scheduled_date: r.get(6)?,
                    due_date: r.get(7)?,
                    estimated_minutes: r.get(8)?,
                    actual_minutes: *actual_map.get(&id).unwrap_or(&0),
                    recurrence: r.get(9)?,
                    completed_at_ms: r.get(10)?,
                    sort_order: r.get(11)?,
                    created_at_ms: r.get(12)?,
                    updated_at_ms: r.get(13)?,
                    subtasks: Vec::new(),
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;

        for t in &mut tasks {
            t.subtasks = self.list_subtasks(&t.id)?;
        }
        Ok(tasks)
    }

    fn list_subtasks(&self, task_id: &str) -> Result<Vec<Subtask>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, task_id, title, completed, sort_order
                 FROM subtasks WHERE task_id = ?1 ORDER BY sort_order ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![task_id], |r| {
                Ok(Subtask {
                    id: r.get(0)?,
                    task_id: r.get(1)?,
                    title: r.get(2)?,
                    completed: r.get::<_, i32>(3)? != 0,
                    sort_order: r.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn save_task(&self, input: SaveTaskInput) -> Result<Task, String> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err("Tiêu đề nhiệm vụ không được để trống".to_string());
        }
        let now = time_util::now_utc_ms();

        if let Some(id) = input.id {
            let existing: Option<(String, Option<i64>, i64, i64)> = self
                .conn
                .query_row(
                    "SELECT status, completed_at_ms, sort_order, created_at_ms FROM tasks WHERE id = ?1",
                    params![id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()
                .map_err(|e| e.to_string())?;

            let (prev_status, prev_completed, sort_order, created_at) =
                existing.unwrap_or(("todo".to_string(), None, 0, now));
            let new_status = input.status.unwrap_or(prev_status);
            let completed_at = if new_status == "done" {
                prev_completed.or(Some(now))
            } else {
                None
            };

            self.conn
                .execute(
                    "INSERT OR REPLACE INTO tasks
                     (id, title, description, subject_id, priority, status, scheduled_date, due_date,
                      estimated_minutes, recurrence, completed_at_ms, sort_order, created_at_ms, updated_at_ms)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                    params![
                        id,
                        title,
                        input.description.unwrap_or_default(),
                        input.subject_id,
                        input.priority.unwrap_or(2).clamp(1, 4),
                        new_status,
                        input.scheduled_date.filter(|s| !s.is_empty()),
                        input.due_date.filter(|s| !s.is_empty()),
                        input.estimated_minutes,
                        input.recurrence.unwrap_or_else(|| "none".to_string()),
                        completed_at,
                        sort_order,
                        created_at,
                        now
                    ],
                )
                .map_err(|e| e.to_string())?;

            return self
                .list_tasks()?
                .into_iter()
                .find(|t| t.id == id)
                .ok_or_else(|| "Không tìm thấy nhiệm vụ".to_string());
        }

        let id = Uuid::new_v4().to_string();
        let next_order: i64 = self
            .conn
            .query_row("SELECT COALESCE(MAX(sort_order) + 1, 0) FROM tasks", [], |r| {
                r.get(0)
            })
            .unwrap_or(0);
        let status = input.status.unwrap_or_else(|| "todo".to_string());
        let completed_at = if status == "done" { Some(now) } else { None };

        self.conn
            .execute(
                "INSERT INTO tasks
                 (id, title, description, subject_id, priority, status, scheduled_date, due_date,
                  estimated_minutes, recurrence, completed_at_ms, sort_order, created_at_ms, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                params![
                    id,
                    title,
                    input.description.unwrap_or_default(),
                    input.subject_id,
                    input.priority.unwrap_or(2).clamp(1, 4),
                    status,
                    input.scheduled_date.filter(|s| !s.is_empty()),
                    input.due_date.filter(|s| !s.is_empty()),
                    input.estimated_minutes,
                    input.recurrence.unwrap_or_else(|| "none".to_string()),
                    completed_at,
                    next_order,
                    now,
                    now
                ],
            )
            .map_err(|e| e.to_string())?;

        self.list_tasks()?
            .into_iter()
            .find(|t| t.id == id)
            .ok_or_else(|| "Không tìm thấy nhiệm vụ vừa tạo".to_string())
    }

    /// Toggles task completion; if completing a recurring task, spawns the next scheduled occurrence cleanly.
    pub fn toggle_task_complete(&self, id: &str) -> Result<Vec<Task>, String> {
        let task = self
            .list_tasks()?
            .into_iter()
            .find(|t| t.id == id)
            .ok_or_else(|| "Không tìm thấy nhiệm vụ".to_string())?;
        let now = time_util::now_utc_ms();

        if task.status == "done" {
            self.conn
                .execute(
                    "UPDATE tasks SET status = 'todo', completed_at_ms = NULL, updated_at_ms = ?1 WHERE id = ?2",
                    params![now, id],
                )
                .map_err(|e| e.to_string())?;
        } else {
            self.conn
                .execute(
                    "UPDATE tasks SET status = 'done', completed_at_ms = ?1, updated_at_ms = ?1 WHERE id = ?2",
                    params![now, id],
                )
                .map_err(|e| e.to_string())?;

            // Generate next occurrence for recurring tasks
            if task.recurrence != "none" {
                let base_date = task
                    .scheduled_date
                    .clone()
                    .or_else(|| task.due_date.clone())
                    .unwrap_or_else(time_util::today_local_date);
                if let Some(next_date) =
                    time_util::next_recurrence_date(&base_date, &task.recurrence)
                {
                    let new_id = Uuid::new_v4().to_string();
                    let next_due = task.due_date.as_ref().and_then(|d| {
                        time_util::next_recurrence_date(d, &task.recurrence)
                    });
                    self.conn
                        .execute(
                            "INSERT INTO tasks
                             (id, title, description, subject_id, priority, status, scheduled_date, due_date,
                              estimated_minutes, recurrence, completed_at_ms, sort_order, created_at_ms, updated_at_ms)
                             VALUES (?1, ?2, ?3, ?4, ?5, 'todo', ?6, ?7, ?8, ?9, NULL, ?10, ?11, ?11)",
                            params![
                                new_id,
                                task.title,
                                task.description,
                                task.subject_id,
                                task.priority,
                                next_date,
                                next_due,
                                task.estimated_minutes,
                                task.recurrence,
                                task.sort_order,
                                now
                            ],
                        )
                        .map_err(|e| e.to_string())?;
                    // Copy subtasks unchecked to the next occurrence
                    for sub in &task.subtasks {
                        let sid = Uuid::new_v4().to_string();
                        let _ = self.conn.execute(
                            "INSERT INTO subtasks (id, task_id, title, completed, sort_order) VALUES (?1, ?2, ?3, 0, ?4)",
                            params![sid, new_id, sub.title, sub.sort_order],
                        );
                    }
                }
            }
        }
        self.list_tasks()
    }

    pub fn delete_task(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM tasks WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn add_subtask(&self, task_id: &str, title: &str) -> Result<Subtask, String> {
        let title = title.trim().to_string();
        if title.is_empty() {
            return Err("Tên nhiệm vụ con không được để trống".to_string());
        }
        let id = Uuid::new_v4().to_string();
        let next_order: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order) + 1, 0) FROM subtasks WHERE task_id = ?1",
                params![task_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        self.conn
            .execute(
                "INSERT INTO subtasks (id, task_id, title, completed, sort_order) VALUES (?1, ?2, ?3, 0, ?4)",
                params![id, task_id, title, next_order],
            )
            .map_err(|e| e.to_string())?;
        Ok(Subtask {
            id,
            task_id: task_id.to_string(),
            title,
            completed: false,
            sort_order: next_order,
        })
    }

    pub fn toggle_subtask(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute(
                "UPDATE subtasks SET completed = CASE completed WHEN 0 THEN 1 ELSE 0 END WHERE id = ?1",
                params![id],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_subtask(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM subtasks WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ========================================================================
    // TIME BLOCKS
    // ========================================================================

    pub fn list_time_blocks_for_range(
        &self,
        start_date: &str,
        end_date: &str,
    ) -> Result<Vec<TimeBlock>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, date, title, subject_id, task_id, start_minute, end_minute, note, created_at_ms
                 FROM time_blocks WHERE date >= ?1 AND date <= ?2
                 ORDER BY date ASC, start_minute ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![start_date, end_date], |r| {
                Ok(TimeBlock {
                    id: r.get(0)?,
                    date: r.get(1)?,
                    title: r.get(2)?,
                    subject_id: r.get(3)?,
                    task_id: r.get(4)?,
                    start_minute: r.get(5)?,
                    end_minute: r.get(6)?,
                    note: r.get(7)?,
                    created_at_ms: r.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn save_time_block(&self, input: SaveTimeBlockInput) -> Result<TimeBlock, String> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err("Tiêu đề khối thời gian không được để trống".to_string());
        }
        let start_m = input.start_minute.clamp(0, 1425);
        let end_m = input.end_minute.clamp(start_m + 15, 1440);
        let now = time_util::now_utc_ms();
        let id = input.id.unwrap_or_else(|| Uuid::new_v4().to_string());
        let note = input.note.unwrap_or_default();

        self.conn
            .execute(
                "INSERT OR REPLACE INTO time_blocks
                 (id, date, title, subject_id, task_id, start_minute, end_minute, note, created_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    id,
                    input.date,
                    title,
                    input.subject_id,
                    input.task_id,
                    start_m,
                    end_m,
                    note,
                    now
                ],
            )
            .map_err(|e| e.to_string())?;

        Ok(TimeBlock {
            id,
            date: input.date,
            title,
            subject_id: input.subject_id,
            task_id: input.task_id,
            start_minute: start_m,
            end_minute: end_m,
            note,
            created_at_ms: now,
        })
    }

    pub fn delete_time_block(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM time_blocks WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ========================================================================
    // COUNTDOWNS
    // ========================================================================

    pub fn list_countdowns(&self) -> Result<Vec<Countdown>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, title, target_date, subject_id, color, pinned, note, created_at_ms
                 FROM countdowns ORDER BY pinned DESC, target_date ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Countdown {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    target_date: r.get(2)?,
                    subject_id: r.get(3)?,
                    color: r.get(4)?,
                    pinned: r.get::<_, i32>(5)? != 0,
                    note: r.get(6)?,
                    created_at_ms: r.get(7)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn save_countdown(&self, input: SaveCountdownInput) -> Result<Countdown, String> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err("Tên sự kiện không được để trống".to_string());
        }
        let id = input.id.unwrap_or_else(|| Uuid::new_v4().to_string());
        let now = time_util::now_utc_ms();
        let note = input.note.unwrap_or_default();

        self.conn
            .execute(
                "INSERT OR REPLACE INTO countdowns
                 (id, title, target_date, subject_id, color, pinned, note, created_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    id,
                    title,
                    input.target_date,
                    input.subject_id,
                    input.color,
                    if input.pinned { 1 } else { 0 },
                    note,
                    now
                ],
            )
            .map_err(|e| e.to_string())?;

        Ok(Countdown {
            id,
            title,
            target_date: input.target_date,
            subject_id: input.subject_id,
            color: input.color,
            pinned: input.pinned,
            note,
            created_at_ms: now,
        })
    }

    pub fn delete_countdown(&self, id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM countdowns WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ========================================================================
    // DAILY RECORDS & WEEKLY REVIEWS
    // ========================================================================

    pub fn get_daily_record(&self, date: &str) -> Result<DailyRecord, String> {
        let row = self
            .conn
            .query_row(
                "SELECT date, quality_rating, energy_level, rest_minutes_manual, daily_note,
                        wins, improvements, locked_standard_snapshot_json, updated_at_ms
                 FROM daily_records WHERE date = ?1",
                params![date],
                |r| {
                    let snap_json: Option<String> = r.get(7)?;
                    let snap = snap_json.and_then(|j| serde_json::from_str(&j).ok());
                    Ok(DailyRecord {
                        date: r.get(0)?,
                        quality_rating: r.get(1)?,
                        energy_level: r.get(2)?,
                        rest_minutes_manual: r.get(3)?,
                        daily_note: r.get(4)?,
                        wins: r.get(5)?,
                        improvements: r.get(6)?,
                        locked_standard_snapshot: snap,
                        updated_at_ms: r.get(8)?,
                    })
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;

        Ok(row.unwrap_or(DailyRecord {
            date: date.to_string(),
            quality_rating: None,
            energy_level: None,
            rest_minutes_manual: 0,
            daily_note: String::new(),
            wins: String::new(),
            improvements: String::new(),
            locked_standard_snapshot: None,
            updated_at_ms: 0,
        }))
    }

    pub fn save_daily_record(&self, input: SaveDailyRecordInput) -> Result<DailyRecord, String> {
        let existing = self.get_daily_record(&input.date)?;
        let now = time_util::now_utc_ms();

        let quality = if input.clear_quality_rating.unwrap_or(false) {
            None
        } else if input.quality_rating.is_some() {
            input.quality_rating.map(|v| v.clamp(1, 5))
        } else {
            existing.quality_rating
        };
        let energy = if input.clear_energy_level.unwrap_or(false) {
            None
        } else if input.energy_level.is_some() {
            input.energy_level.map(|v| v.clamp(1, 5))
        } else {
            existing.energy_level
        };
        let rest_manual = input
            .rest_minutes_manual
            .unwrap_or(existing.rest_minutes_manual)
            .max(0);
        let daily_note = input.daily_note.unwrap_or(existing.daily_note);
        let wins = input.wins.unwrap_or(existing.wins);
        let improvements = input.improvements.unwrap_or(existing.improvements);
        let snap_json = existing
            .locked_standard_snapshot
            .as_ref()
            .and_then(|s| serde_json::to_string(s).ok());

        self.conn
            .execute(
                "INSERT OR REPLACE INTO daily_records
                 (date, quality_rating, energy_level, rest_minutes_manual, daily_note,
                  wins, improvements, locked_standard_snapshot_json, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    input.date,
                    quality,
                    energy,
                    rest_manual,
                    daily_note,
                    wins,
                    improvements,
                    snap_json,
                    now
                ],
            )
            .map_err(|e| e.to_string())?;

        self.get_daily_record(&input.date)
    }

    pub fn list_all_daily_records(&self) -> Result<Vec<DailyRecord>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT date, quality_rating, energy_level, rest_minutes_manual, daily_note,
                        wins, improvements, locked_standard_snapshot_json, updated_at_ms
                 FROM daily_records ORDER BY date DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let snap_json: Option<String> = r.get(7)?;
                let snap = snap_json.and_then(|j| serde_json::from_str(&j).ok());
                Ok(DailyRecord {
                    date: r.get(0)?,
                    quality_rating: r.get(1)?,
                    energy_level: r.get(2)?,
                    rest_minutes_manual: r.get(3)?,
                    daily_note: r.get(4)?,
                    wins: r.get(5)?,
                    improvements: r.get(6)?,
                    locked_standard_snapshot: snap,
                    updated_at_ms: r.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn get_weekly_review(&self, week_start: &str) -> Result<WeeklyReview, String> {
        let row = self
            .conn
            .query_row(
                "SELECT week_start, summary_note, highlights, adjustments, satisfaction_rating, updated_at_ms
                 FROM weekly_reviews WHERE week_start = ?1",
                params![week_start],
                |r| {
                    Ok(WeeklyReview {
                        week_start: r.get(0)?,
                        summary_note: r.get(1)?,
                        highlights: r.get(2)?,
                        adjustments: r.get(3)?,
                        satisfaction_rating: r.get(4)?,
                        updated_at_ms: r.get(5)?,
                    })
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;

        Ok(row.unwrap_or(WeeklyReview {
            week_start: week_start.to_string(),
            summary_note: String::new(),
            highlights: String::new(),
            adjustments: String::new(),
            satisfaction_rating: None,
            updated_at_ms: 0,
        }))
    }

    pub fn save_weekly_review(&self, input: SaveWeeklyReviewInput) -> Result<WeeklyReview, String> {
        let now = time_util::now_utc_ms();
        self.conn
            .execute(
                "INSERT OR REPLACE INTO weekly_reviews
                 (week_start, summary_note, highlights, adjustments, satisfaction_rating, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    input.week_start,
                    input.summary_note,
                    input.highlights,
                    input.adjustments,
                    input.satisfaction_rating.map(|v| v.clamp(1, 5)),
                    now
                ],
            )
            .map_err(|e| e.to_string())?;
        self.get_weekly_review(&input.week_start)
    }

    pub fn list_all_weekly_reviews(&self) -> Result<Vec<WeeklyReview>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT week_start, summary_note, highlights, adjustments, satisfaction_rating, updated_at_ms
                 FROM weekly_reviews ORDER BY week_start DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(WeeklyReview {
                    week_start: r.get(0)?,
                    summary_note: r.get(1)?,
                    highlights: r.get(2)?,
                    adjustments: r.get(3)?,
                    satisfaction_rating: r.get(4)?,
                    updated_at_ms: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    // ========================================================================
    // SETTINGS
    // ========================================================================

    pub fn get_settings(&self) -> Result<AppSettings, String> {
        let json: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'app_settings'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        Ok(json
            .and_then(|s| serde_json::from_str::<AppSettings>(&s).ok())
            .unwrap_or_default())
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let json = serde_json::to_string(settings).map_err(|e| e.to_string())?;
        self.conn
            .execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('app_settings', ?1)",
                params![json],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_window_bounds(&self, label: &str) -> Option<WindowBounds> {
        let key = format!("window_bounds_{label}");
        let json: Option<String> = self
            .conn
            .query_row("SELECT value FROM settings WHERE key = ?1", params![key], |r| {
                r.get(0)
            })
            .optional()
            .ok()
            .flatten();
        json.and_then(|s| serde_json::from_str::<WindowBounds>(&s).ok())
    }

    pub fn save_window_bounds(&self, label: &str, bounds: &WindowBounds) {
        let key = format!("window_bounds_{label}");
        if let Ok(json) = serde_json::to_string(bounds) {
            let _ = self.conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
                params![key, json],
            );
        }
    }

    pub fn patch_session_feedback(
        &self,
        id: &str,
        quality_rating: Option<i32>,
        note: Option<String>,
    ) -> Result<(), String> {
        let now = time_util::now_utc_ms();
        if let Some(q) = quality_rating {
            self.conn
                .execute(
                    "UPDATE study_sessions SET quality_rating = ?1, updated_at_ms = ?2 WHERE id = ?3",
                    params![q.clamp(1, 5), now, id],
                )
                .map_err(|e| e.to_string())?;
        }
        if let Some(n) = note {
            self.conn
                .execute(
                    "UPDATE study_sessions SET note = ?1, updated_at_ms = ?2 WHERE id = ?3",
                    params![n, now, id],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    // ========================================================================
    // BACKUP, RESTORE, EXPORT, STORAGE INFO
    // ========================================================================

    pub fn build_backup_payload(&self) -> Result<BackupPayload, String> {
        Ok(BackupPayload {
            schema_version: SCHEMA_VERSION,
            exported_at_ms: time_util::now_utc_ms(),
            app_version: env!("CARGO_PKG_VERSION").to_string(),
            subjects: self.list_subjects(true)?,
            evaluation_standards: self.list_evaluation_standards()?,
            study_sessions: self.list_all_sessions()?,
            tasks: self.list_tasks()?,
            time_blocks: self.list_time_blocks_for_range("0000-01-01", "9999-12-31")?,
            countdowns: self.list_countdowns()?,
            daily_records: self.list_all_daily_records()?,
            weekly_reviews: self.list_all_weekly_reviews()?,
            settings: self.get_settings()?,
        })
    }

    pub fn create_auto_backup_file(&self, tag: &str) -> Result<PathBuf, String> {
        let payload = self.build_backup_payload()?;
        let json = serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())?;
        let backups_dir = self.data_dir.join("backups");
        fs::create_dir_all(&backups_dir).map_err(|e| e.to_string())?;
        let stamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
        let path = backups_dir.join(format!("axiom_{tag}_{stamp}.json"));
        fs::write(&path, json).map_err(|e| e.to_string())?;

        // Retain at most 30 rolling backups
        if let Ok(entries) = fs::read_dir(&backups_dir) {
            let mut files: Vec<PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("json"))
                .collect();
            files.sort();
            if files.len() > 30 {
                for old in &files[..files.len() - 30] {
                    let _ = fs::remove_file(old);
                }
            }
        }
        Ok(path)
    }

    pub fn restore_from_backup_payload(&mut self, payload: BackupPayload) -> Result<(), String> {
        if payload.schema_version <= 0 || payload.schema_version > SCHEMA_VERSION {
            return Err(format!(
                "Phiên bản bản sao lưu không tương thích (v{})",
                payload.schema_version
            ));
        }

        // Safety pre-restore backup first!
        let _ = self.create_auto_backup_file("pre_restore");

        let tx = self.conn.transaction().map_err(|e| e.to_string())?;
        tx.execute_batch(
            "DELETE FROM session_segments;
             DELETE FROM study_sessions;
             DELETE FROM subtasks;
             DELETE FROM time_blocks;
             DELETE FROM countdowns;
             DELETE FROM tasks;
             DELETE FROM evaluation_tiers;
             DELETE FROM evaluation_standards;
             DELETE FROM daily_records;
             DELETE FROM weekly_reviews;
             DELETE FROM subjects;",
        )
        .map_err(|e| e.to_string())?;

        for s in &payload.subjects {
            tx.execute(
                "INSERT INTO subjects (id, name, color, weekly_goal_minutes, archived, sort_order, created_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![s.id, s.name, s.color, s.weekly_goal_minutes, if s.archived { 1 } else { 0 }, s.sort_order, s.created_at_ms],
            )
            .map_err(|e| e.to_string())?;
        }

        for std in &payload.evaluation_standards {
            tx.execute(
                "INSERT INTO evaluation_standards
                 (id, name, description, start_date, end_date, is_default, is_active_override,
                  daily_rest_target_minutes, min_quality_for_top_tier, created_at_ms, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                params![
                    std.id,
                    std.name,
                    std.description,
                    std.start_date,
                    std.end_date,
                    if std.is_default { 1 } else { 0 },
                    if std.is_active_override { 1 } else { 0 },
                    std.daily_rest_target_minutes,
                    std.min_quality_for_top_tier,
                    std.created_at_ms,
                    std.updated_at_ms
                ],
            )
            .map_err(|e| e.to_string())?;
            for t in &std.tiers {
                tx.execute(
                    "INSERT INTO evaluation_tiers (id, standard_id, name, min_minutes, color, sort_order, is_target_met)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![t.id, std.id, t.name, t.min_minutes, t.color, t.sort_order, if t.is_target_met { 1 } else { 0 }],
                )
                .map_err(|e| e.to_string())?;
            }
        }

        for t in &payload.tasks {
            tx.execute(
                "INSERT INTO tasks
                 (id, title, description, subject_id, priority, status, scheduled_date, due_date,
                  estimated_minutes, recurrence, completed_at_ms, sort_order, created_at_ms, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                params![
                    t.id, t.title, t.description, t.subject_id, t.priority, t.status,
                    t.scheduled_date, t.due_date, t.estimated_minutes, t.recurrence,
                    t.completed_at_ms, t.sort_order, t.created_at_ms, t.updated_at_ms
                ],
            )
            .map_err(|e| e.to_string())?;
            for st in &t.subtasks {
                tx.execute(
                    "INSERT INTO subtasks (id, task_id, title, completed, sort_order) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![st.id, t.id, st.title, if st.completed { 1 } else { 0 }, st.sort_order],
                )
                .map_err(|e| e.to_string())?;
            }
        }

        for sess in &payload.study_sessions {
            tx.execute(
                "INSERT INTO study_sessions
                 (id, subject_id, task_id, started_at_ms, ended_at_ms, total_active_ms, total_paused_ms,
                  quality_rating, note, source, end_reason, created_at_ms, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                params![
                    sess.id, sess.subject_id, sess.task_id, sess.started_at_ms, sess.ended_at_ms,
                    sess.total_active_ms, sess.total_paused_ms, sess.quality_rating, sess.note,
                    sess.source, sess.end_reason, sess.created_at_ms, sess.updated_at_ms
                ],
            )
            .map_err(|e| e.to_string())?;
            for seg in &sess.segments {
                tx.execute(
                    "INSERT INTO session_segments (id, session_id, start_ms, end_ms, kind) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![seg.id, sess.id, seg.start_ms, seg.end_ms, seg.kind],
                )
                .map_err(|e| e.to_string())?;
            }
        }

        for b in &payload.time_blocks {
            tx.execute(
                "INSERT INTO time_blocks (id, date, title, subject_id, task_id, start_minute, end_minute, note, created_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![b.id, b.date, b.title, b.subject_id, b.task_id, b.start_minute, b.end_minute, b.note, b.created_at_ms],
            )
            .map_err(|e| e.to_string())?;
        }

        for c in &payload.countdowns {
            tx.execute(
                "INSERT INTO countdowns (id, title, target_date, subject_id, color, pinned, note, created_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![c.id, c.title, c.target_date, c.subject_id, c.color, if c.pinned { 1 } else { 0 }, c.note, c.created_at_ms],
            )
            .map_err(|e| e.to_string())?;
        }

        for dr in &payload.daily_records {
            let snap_json = dr
                .locked_standard_snapshot
                .as_ref()
                .and_then(|s| serde_json::to_string(s).ok());
            tx.execute(
                "INSERT INTO daily_records
                 (date, quality_rating, energy_level, rest_minutes_manual, daily_note, wins, improvements, locked_standard_snapshot_json, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    dr.date, dr.quality_rating, dr.energy_level, dr.rest_minutes_manual,
                    dr.daily_note, dr.wins, dr.improvements, snap_json, dr.updated_at_ms
                ],
            )
            .map_err(|e| e.to_string())?;
        }

        for wr in &payload.weekly_reviews {
            tx.execute(
                "INSERT INTO weekly_reviews (week_start, summary_note, highlights, adjustments, satisfaction_rating, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![wr.week_start, wr.summary_note, wr.highlights, wr.adjustments, wr.satisfaction_rating, wr.updated_at_ms],
            )
            .map_err(|e| e.to_string())?;
        }

        let settings_json = serde_json::to_string(&payload.settings).map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('app_settings', ?1)",
            params![settings_json],
        )
        .map_err(|e| e.to_string())?;

        tx.commit().map_err(|e| e.to_string())?;
        self.log_system_event("backup_restored", "Khôi phục dữ liệu từ bản sao lưu thành công");
        Ok(())
    }

    pub fn export_sessions_csv(&self) -> Result<String, String> {
        let subjects: HashMap<String, String> = self
            .list_subjects(true)?
            .into_iter()
            .map(|s| (s.id, s.name))
            .collect();
        let sessions = self.list_all_sessions()?;
        let mut out = String::from("\u{FEFF}id,date,started_at,ended_at,active_minutes,paused_minutes,subject,quality,source,end_reason,note\n");
        for s in sessions {
            let date = time_util::local_date_from_ms(s.started_at_ms);
            let start_iso = chrono::DateTime::from_timestamp_millis(s.started_at_ms)
                .map(|d| d.with_timezone(&chrono::Local).to_rfc3339())
                .unwrap_or_default();
            let end_iso = chrono::DateTime::from_timestamp_millis(s.ended_at_ms)
                .map(|d| d.with_timezone(&chrono::Local).to_rfc3339())
                .unwrap_or_default();
            let subj = s
                .subject_id
                .as_ref()
                .and_then(|id| subjects.get(id))
                .cloned()
                .unwrap_or_default();
            let esc = |v: &str| format!("\"{}\"", v.replace('"', "\"\""));
            out.push_str(&format!(
                "{},{},{},{},{:.2},{:.2},{},{},{},{},{}\n",
                s.id,
                date,
                start_iso,
                end_iso,
                s.total_active_ms as f64 / 60_000.0,
                s.total_paused_ms as f64 / 60_000.0,
                esc(&subj),
                s.quality_rating.map(|q| q.to_string()).unwrap_or_default(),
                s.source,
                s.end_reason,
                esc(&s.note)
            ));
        }
        Ok(out)
    }

    pub fn get_storage_info(&self) -> Result<StorageInfo, String> {
        let db_size_bytes = fs::metadata(&self.db_path).map(|m| m.len()).unwrap_or(0);
        let backups_dir = self.data_dir.join("backups");
        let backup_count = fs::read_dir(&backups_dir)
            .map(|rd| {
                rd.flatten()
                    .filter(|e| e.path().extension().and_then(|s| s.to_str()) == Some("json"))
                    .count()
            })
            .unwrap_or(0);
        let session_count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM study_sessions", [], |r| r.get(0))
            .unwrap_or(0);
        let task_count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM tasks", [], |r| r.get(0))
            .unwrap_or(0);
        Ok(StorageInfo {
            data_dir: self.data_dir.to_string_lossy().to_string(),
            db_path: self.db_path.to_string_lossy().to_string(),
            db_size_bytes,
            backup_count,
            session_count: session_count as usize,
            task_count: task_count as usize,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_backup_restore_roundtrip_and_csv_export() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();

        let subj = db
            .create_subject(CreateSubjectInput {
                name: "Vật lý lượng tử".into(),
                color: "#5A94D6".into(),
                weekly_goal_minutes: Some(480),
            })
            .unwrap();

        let task = db
            .save_task(SaveTaskInput {
                id: None,
                title: "Đọc chương 3".into(),
                description: Some("Ghi chú kỹ".into()),
                subject_id: Some(subj.id.clone()),
                priority: Some(3),
                status: None,
                scheduled_date: Some("2026-06-20".into()),
                due_date: Some("2026-06-22".into()),
                estimated_minutes: Some(90),
                recurrence: Some("weekly".into()),
            })
            .unwrap();
        db.add_subtask(&task.id, "Làm bài tập 3.1").unwrap();

        let now = time_util::now_utc_ms();
        db.save_manual_or_edit_session(SaveSessionInput {
            id: None,
            subject_id: Some(subj.id.clone()),
            task_id: Some(task.id.clone()),
            started_at_ms: now - 3_600_000,
            ended_at_ms: now,
            total_paused_ms: Some(300_000),
            quality_rating: Some(5),
            note: "Học sâu, rất \"hiệu quả\"".into(),
        })
        .unwrap();

        db.save_daily_record(SaveDailyRecordInput {
            date: "2026-06-20".into(),
            quality_rating: Some(4),
            clear_quality_rating: None,
            energy_level: Some(5),
            clear_energy_level: None,
            rest_minutes_manual: Some(45),
            daily_note: Some("Ghi chú tiếng Việt có dấu đầy đủ".into()),
            wins: Some("Tập trung tốt".into()),
            improvements: Some("Ngủ sớm hơn".into()),
        })
        .unwrap();

        // Verify CSV UTF-8 BOM and RFC4180 quote escaping
        let csv = db.export_sessions_csv().unwrap();
        assert!(csv.starts_with('\u{FEFF}'));
        assert!(csv.contains("Vật lý lượng tử"));
        assert!(csv.contains("\"Học sâu, rất \"\"hiệu quả\"\"\""));

        // Snapshot backup, wipe/mutate DB, then restore
        let backup = db.build_backup_payload().unwrap();
        db.delete_task(&task.id).unwrap();
        assert!(db.list_tasks().unwrap().is_empty());

        db.restore_from_backup_payload(backup).unwrap();
        let restored_tasks = db.list_tasks().unwrap();
        assert_eq!(restored_tasks.len(), 1);
        assert_eq!(restored_tasks[0].subtasks.len(), 1);
        assert_eq!(db.list_all_sessions().unwrap().len(), 1);
        let rec = db.get_daily_record("2026-06-20").unwrap();
        assert_eq!(rec.quality_rating, Some(4));
        assert_eq!(rec.rest_minutes_manual, 45);
    }

    #[test]
    fn test_recurring_task_spawns_next_occurrence_and_clear_daily_ratings() {
        let dir = TempDir::new().unwrap();
        let db = Database::open_in_dir(dir.path()).unwrap();

        let task = db
            .save_task(SaveTaskInput {
                id: None,
                title: "Luyện đề Toán".into(),
                description: None,
                subject_id: None,
                priority: Some(3),
                status: None,
                scheduled_date: Some("2026-06-15".into()),
                due_date: Some("2026-06-15".into()),
                estimated_minutes: Some(60),
                recurrence: Some("daily".into()),
            })
            .unwrap();
        let sub = db.add_subtask(&task.id, "Chữa câu khó").unwrap();
        db.toggle_subtask(&sub.id).unwrap();

        let all = db.toggle_task_complete(&task.id).unwrap();
        assert_eq!(all.len(), 2);
        let next = all.iter().find(|t| t.id != task.id).unwrap();
        assert_eq!(next.status, "todo");
        assert_eq!(next.scheduled_date.as_deref(), Some("2026-06-16"));
        assert_eq!(next.subtasks.len(), 1);
        assert!(!next.subtasks[0].completed);

        // Verify explicit clearing of quality/energy ratings
        db.save_daily_record(SaveDailyRecordInput {
            date: "2026-06-15".into(),
            quality_rating: Some(4),
            clear_quality_rating: None,
            energy_level: Some(3),
            clear_energy_level: None,
            rest_minutes_manual: None,
            daily_note: None,
            wins: None,
            improvements: None,
        })
        .unwrap();
        let cleared = db
            .save_daily_record(SaveDailyRecordInput {
                date: "2026-06-15".into(),
                quality_rating: None,
                clear_quality_rating: Some(true),
                energy_level: None,
                clear_energy_level: Some(true),
                rest_minutes_manual: None,
                daily_note: None,
                wins: None,
                improvements: None,
            })
            .unwrap();
        assert_eq!(cleared.quality_rating, None);
        assert_eq!(cleared.energy_level, None);
    }

    #[test]
    fn test_custom_standard_without_zero_tier_handles_low_duration() {
        let dir = TempDir::new().unwrap();
        let mut db = Database::open_in_dir(dir.path()).unwrap();
        let std = db
            .save_evaluation_standard(SaveStandardInput {
                id: None,
                name: "Chỉ từ 4g".into(),
                description: String::new(),
                start_date: None,
                end_date: None,
                is_default: false,
                is_active_override: true,
                daily_rest_target_minutes: None,
                min_quality_for_top_tier: None,
                tiers: vec![
                    SaveTierInput {
                        id: None,
                        name: "Đạt".into(),
                        min_minutes: 240,
                        color: "#5B9E87".into(),
                        is_target_met: true,
                    },
                    SaveTierInput {
                        id: None,
                        name: "Xuất sắc".into(),
                        min_minutes: 480,
                        color: "#E5A94C".into(),
                        is_target_met: true,
                    },
                ],
            })
            .unwrap();
        assert_eq!(std.tiers.len(), 2);

        let today = time_util::today_local_date();
        let ev = db.evaluate_day(&today, 30 * 60_000, 0).unwrap();
        assert_eq!(ev.current_tier_name, "Dưới ngưỡng");
        assert!(!ev.is_target_met);
        assert_eq!(ev.next_tier_name.as_deref(), Some("Đạt"));
        assert_eq!(ev.remaining_to_next_ms, Some(210 * 60_000));
    }
}
