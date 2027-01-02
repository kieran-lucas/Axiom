use crate::db::Database;
use crate::engine::StudyEngine;
use crate::models::*;
use crate::time_util;
use std::collections::{HashMap, HashSet};

pub fn compute_analytics_report(
    db: &Database,
    engine: &StudyEngine,
    start_date: &str,
    end_date: &str,
    filter_subject_id: Option<&str>,
) -> Result<AnalyticsReport, String> {
    let dates = time_util::date_range_inclusive(start_date, end_date);
    if dates.is_empty() {
        return Err("Khoảng thời gian thống kê không hợp lệ".to_string());
    }

    let (range_start_ms, _) = time_util::local_day_bounds_ms(&dates[0])
        .ok_or_else(|| "Ngày bắt đầu không hợp lệ".to_string())?;
    let (_, range_end_ms) = time_util::local_day_bounds_ms(dates.last().unwrap())
        .ok_or_else(|| "Ngày kết thúc không hợp lệ".to_string())?;

    let subjects = db.list_subjects(true)?;
    let subject_map: HashMap<String, Subject> =
        subjects.into_iter().map(|s| (s.id.clone(), s)).collect();

    let sessions = db.list_sessions_in_ms_range(range_start_ms, range_end_ms, filter_subject_id)?;
    let time_blocks = db.list_time_blocks_for_range(start_date, end_date)?;

    // Planned minutes per date (respecting subject filter if present)
    let mut planned_by_date: HashMap<String, i64> = HashMap::new();
    for tb in &time_blocks {
        if let Some(fs) = filter_subject_id {
            if tb.subject_id.as_deref() != Some(fs) {
                continue;
            }
        }
        *planned_by_date.entry(tb.date.clone()).or_insert(0) += (tb.end_minute - tb.start_minute).max(0);
    }

    // Aggregate per-date study_ms, rest_ms, session_count, per-subject study_ms, and 24h circadian rhythm
    let mut study_by_date: HashMap<String, i64> = HashMap::new();
    let mut rest_by_date: HashMap<String, i64> = HashMap::new();
    let mut sessions_by_date: HashMap<String, HashSet<String>> = HashMap::new();
    let mut study_by_subject: HashMap<Option<String>, (i64, HashSet<String>)> = HashMap::new();
    let mut hourly_ms = vec![0i64; 24];

    let active_sid = engine.active_session_id();
    for sess in &sessions {
        if active_sid == Some(sess.id.as_str()) {
            continue;
        }
        for seg in &sess.segments {
            let clipped_start = seg.start_ms.max(range_start_ms);
            let clipped_end = seg.end_ms.min(range_end_ms);
            if clipped_end <= clipped_start {
                continue;
            }
            if seg.kind == "study" {
                accumulate_hourly_ms(&mut hourly_ms, clipped_start, clipped_end);
            }
            for (d, cs, ce) in time_util::split_interval_by_local_day(clipped_start, clipped_end) {
                let dur = ce - cs;
                if seg.kind == "study" {
                    *study_by_date.entry(d.clone()).or_insert(0) += dur;
                    sessions_by_date.entry(d).or_default().insert(sess.id.clone());
                    let entry = study_by_subject
                        .entry(sess.subject_id.clone())
                        .or_insert_with(|| (0, HashSet::new()));
                    entry.0 += dur;
                    entry.1.insert(sess.id.clone());
                } else if seg.kind == "pause" {
                    *rest_by_date.entry(d).or_insert(0) += dur;
                }
            }
        }
    }

    // Include live active session contribution on any date in range
    for d in &dates {
        let (live_study, live_rest, live_subj) = engine.active_contribution_for_date(d);
        if live_study > 0 || live_rest > 0 {
            let subj_matches = filter_subject_id
                .map(|fs| live_subj.as_deref() == Some(fs))
                .unwrap_or(true);
            if subj_matches {
                if live_study > 0 {
                    *study_by_date.entry(d.clone()).or_insert(0) += live_study;
                    sessions_by_date
                        .entry(d.clone())
                        .or_default()
                        .insert("__live__".to_string());
                    let entry = study_by_subject
                        .entry(live_subj)
                        .or_insert_with(|| (0, HashSet::new()));
                    entry.0 += live_study;
                    entry.1.insert("__live__".to_string());
                }
                if live_rest > 0 {
                    *rest_by_date.entry(d.clone()).or_insert(0) += live_rest;
                }
            }
        }
    }

    let mut daily_points = Vec::with_capacity(dates.len());
    let mut total_study_ms = 0i64;
    let mut total_rest_ms = 0i64;
    let mut active_days = 0usize;
    let mut target_met_days = 0usize;
    let mut quality_sum = 0i64;
    let mut quality_count = 0usize;
    let mut planned_total_minutes = 0i64;
    let mut best_day_date: Option<String> = None;
    let mut best_day_ms = 0i64;

    let mut tier_counts: HashMap<String, (String, usize)> = HashMap::new();
    // Phase comparison accumulator: standard_id -> (name, min_date, max_date, active_days, total_ms, target_met, q_sum, q_cnt)
    let mut phase_acc: HashMap<String, (String, String, String, usize, i64, usize, i64, usize)> =
        HashMap::new();

    for d in &dates {
        let s_ms = *study_by_date.get(d).unwrap_or(&0);
        let daily_rec = db.get_daily_record(d)?;
        let r_ms = *rest_by_date.get(d).unwrap_or(&0) + daily_rec.rest_minutes_manual * 60_000;
        let eval = db.evaluate_day(d, s_ms, r_ms)?;
        let planned_m = *planned_by_date.get(d).unwrap_or(&0);
        let sess_cnt = sessions_by_date.get(d).map(|s| s.len()).unwrap_or(0);

        total_study_ms += s_ms;
        total_rest_ms += r_ms;
        planned_total_minutes += planned_m;

        if s_ms > 0 {
            active_days += 1;
            if s_ms > best_day_ms {
                best_day_ms = s_ms;
                best_day_date = Some(d.clone());
            }
        }
        if eval.is_target_met {
            target_met_days += 1;
        }
        if let Some(q) = eval.quality_rating {
            quality_sum += q as i64;
            quality_count += 1;
        }

        // Count tier distribution only for days up to today (don't count future days in a month view)
        let today = time_util::today_local_date();
        if d.as_str() <= today.as_str() {
            let tc = tier_counts
                .entry(eval.current_tier_name.clone())
                .or_insert_with(|| (eval.current_tier_color.clone(), 0));
            tc.1 += 1;

            if s_ms > 0 || eval.quality_rating.is_some() {
                let pa = phase_acc.entry(eval.standard_id.clone()).or_insert_with(|| {
                    (
                        eval.standard_name.clone(),
                        d.clone(),
                        d.clone(),
                        0,
                        0,
                        0,
                        0,
                        0,
                    )
                });
                if d < &pa.1 {
                    pa.1 = d.clone();
                }
                if d > &pa.2 {
                    pa.2 = d.clone();
                }
                if s_ms > 0 {
                    pa.3 += 1;
                }
                pa.4 += s_ms;
                if eval.is_target_met {
                    pa.5 += 1;
                }
                if let Some(q) = eval.quality_rating {
                    pa.6 += q as i64;
                    pa.7 += 1;
                }
            }
        }

        daily_points.push(DailyAnalyticsPoint {
            date: d.clone(),
            study_ms: s_ms,
            rest_ms: r_ms,
            planned_minutes: planned_m,
            tier_name: eval.current_tier_name,
            tier_color: eval.current_tier_color,
            is_target_met: eval.is_target_met,
            quality_rating: eval.quality_rating,
            session_count: sess_cnt,
            standard_name: eval.standard_name,
        });
    }

    // Subject breakdown
    let mut subject_breakdown: Vec<SubjectBreakdownItem> = study_by_subject
        .into_iter()
        .map(|(sid, (ms, sset))| {
            let (name, color, goal) = match sid.as_ref().and_then(|id| subject_map.get(id)) {
                Some(s) => (s.name.clone(), s.color.clone(), s.weekly_goal_minutes),
                None => ("Không phân môn".to_string(), "#94A8BE".to_string(), None),
            };
            SubjectBreakdownItem {
                subject_id: sid,
                subject_name: name,
                color,
                study_ms: ms,
                share_ratio: if total_study_ms > 0 {
                    ms as f64 / total_study_ms as f64
                } else {
                    0.0
                },
                session_count: sset.len(),
                weekly_goal_minutes: goal,
            }
        })
        .collect();
    subject_breakdown.sort_by_key(|item| std::cmp::Reverse(item.study_ms));

    // Tier distribution
    let elapsed_days_total: usize = tier_counts.values().map(|v| v.1).sum();
    let mut tier_distribution: Vec<TierDistributionItem> = tier_counts
        .into_iter()
        .map(|(name, (color, count))| TierDistributionItem {
            tier_name: name,
            color,
            days_count: count,
            share_ratio: if elapsed_days_total > 0 {
                count as f64 / elapsed_days_total as f64
            } else {
                0.0
            },
        })
        .collect();
    tier_distribution.sort_by_key(|t| std::cmp::Reverse(t.days_count));

    // Phase comparisons
    let mut phase_comparisons: Vec<PhaseComparisonItem> = phase_acc
        .into_iter()
        .map(
            |(std_id, (std_name, min_d, max_d, act_days, tot_ms, met_days, q_sum, q_cnt))| {
                PhaseComparisonItem {
                    standard_id: std_id,
                    standard_name: std_name,
                    date_range_label: if min_d == max_d {
                        min_d
                    } else {
                        format!("{min_d} → {max_d}")
                    },
                    active_days: act_days,
                    total_study_ms: tot_ms,
                    avg_daily_ms: if act_days > 0 {
                        tot_ms / act_days as i64
                    } else {
                        0
                    },
                    target_hit_rate: if act_days > 0 {
                        met_days as f64 / act_days as f64
                    } else {
                        0.0
                    },
                    avg_quality: if q_cnt > 0 {
                        Some(q_sum as f64 / q_cnt as f64)
                    } else {
                        None
                    },
                }
            },
        )
        .collect();
    phase_comparisons.sort_by_key(|p| std::cmp::Reverse(p.total_study_ms));

    // Compute active study streak ending today (or yesterday if today hasn't started yet)
    let current_streak_days = compute_study_streak(db, engine)?;

    let denom_days = elapsed_days_total.max(1);
    Ok(AnalyticsReport {
        range_start: start_date.to_string(),
        range_end: end_date.to_string(),
        total_study_ms,
        total_rest_ms,
        active_days,
        total_days: dates.len(),
        avg_daily_ms: total_study_ms / denom_days as i64,
        avg_active_day_ms: if active_days > 0 {
            total_study_ms / active_days as i64
        } else {
            0
        },
        target_met_days,
        target_hit_rate: target_met_days as f64 / denom_days as f64,
        avg_quality: if quality_count > 0 {
            Some(quality_sum as f64 / quality_count as f64)
        } else {
            None
        },
        planned_total_minutes,
        actual_total_minutes: total_study_ms / 60_000,
        current_streak_days,
        best_day_date,
        best_day_ms,
        daily_points,
        subject_breakdown,
        tier_distribution,
        phase_comparisons,
        hourly_distribution_ms: hourly_ms,
    })
}

/// Distributes a UTC interval [start_ms, end_ms] accurately across the 24 local clock hours (0..23).
fn accumulate_hourly_ms(buckets: &mut [i64], start_ms: i64, end_ms: i64) {
    use chrono::{Local, TimeZone, Timelike};
    if end_ms <= start_ms || buckets.len() < 24 {
        return;
    }
    let mut cursor = start_ms;
    for _ in 0..2000 {
        if cursor >= end_ms {
            break;
        }
        let Some(dt) = Local.timestamp_millis_opt(cursor).single() else {
            break;
        };
        let hour = dt.hour() as usize;
        // Milliseconds remaining in this local clock hour
        let ms_into_hour =
            (dt.minute() as i64 * 60 + dt.second() as i64) * 1000 + (dt.nanosecond() as i64 / 1_000_000);
        let next_hour_ms = cursor + (3_600_000 - ms_into_hour).max(1);
        let chunk_end = end_ms.min(next_hour_ms);
        if chunk_end > cursor && hour < 24 {
            buckets[hour] += chunk_end - cursor;
        }
        cursor = chunk_end;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{Local, TimeZone};

    #[test]
    fn test_accumulate_hourly_ms_splits_across_clock_hours() {
        let start = Local
            .with_ymd_and_hms(2026, 7, 10, 9, 40, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let end = Local
            .with_ymd_and_hms(2026, 7, 10, 11, 15, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let mut buckets = vec![0i64; 24];
        accumulate_hourly_ms(&mut buckets, start, end);
        assert_eq!(buckets[9], 20 * 60_000);
        assert_eq!(buckets[10], 60 * 60_000);
        assert_eq!(buckets[11], 15 * 60_000);
        assert_eq!(buckets.iter().sum::<i64>(), end - start);
    }
}

pub fn compute_year_heatmap(
    db: &Database,
    engine: &StudyEngine,
    year: i32,
) -> Result<Vec<HeatmapDay>, String> {
    let start_date = format!("{year:04}-01-01");
    let end_date = format!("{year:04}-12-31");
    let dates = time_util::date_range_inclusive(&start_date, &end_date);
    if dates.is_empty() {
        return Ok(Vec::new());
    }
    let (range_start_ms, _) = time_util::local_day_bounds_ms(&start_date).unwrap();
    let (_, range_end_ms) = time_util::local_day_bounds_ms(&end_date).unwrap();

    let sessions = db.list_sessions_in_ms_range(range_start_ms, range_end_ms, None)?;
    let mut study_by_date: HashMap<String, i64> = HashMap::new();
    let mut sess_by_date: HashMap<String, HashSet<String>> = HashMap::new();

    let active_sid = engine.active_session_id();
    for sess in &sessions {
        if active_sid == Some(sess.id.as_str()) {
            continue;
        }
        for seg in &sess.segments {
            if seg.kind != "study" {
                continue;
            }
            let cs = seg.start_ms.max(range_start_ms);
            let ce = seg.end_ms.min(range_end_ms);
            if ce <= cs {
                continue;
            }
            for (d, s, e) in time_util::split_interval_by_local_day(cs, ce) {
                *study_by_date.entry(d.clone()).or_insert(0) += e - s;
                sess_by_date.entry(d).or_default().insert(sess.id.clone());
            }
        }
    }

    let today = time_util::today_local_date();
    let (live_study, _, _) = engine.active_contribution_for_date(&today);
    if live_study > 0 && today.starts_with(&format!("{year:04}-")) {
        *study_by_date.entry(today.clone()).or_insert(0) += live_study;
        sess_by_date
            .entry(today)
            .or_default()
            .insert("__live__".to_string());
    }

    let mut out = Vec::with_capacity(dates.len());
    for d in dates {
        let ms = *study_by_date.get(&d).unwrap_or(&0);
        let eval = db.evaluate_day(&d, ms, 0)?;
        let level: u8 = if ms <= 0 {
            0
        } else {
            let ratio = eval.progress_ratio;
            if ratio >= 0.85 {
                4
            } else if ratio >= 0.55 {
                3
            } else if ratio >= 0.28 {
                2
            } else {
                1
            }
        };
        out.push(HeatmapDay {
            date: d.clone(),
            study_ms: ms,
            level,
            tier_name: eval.current_tier_name,
            tier_color: eval.current_tier_color,
            session_count: sess_by_date.get(&d).map(|s| s.len()).unwrap_or(0),
        });
    }
    Ok(out)
}

pub fn compute_study_streak(db: &Database, engine: &StudyEngine) -> Result<usize, String> {
    let today = time_util::today_local_date();
    let mut streak = 0usize;
    for offset in 0..365 {
        let Some(d) = time_util::add_days(&today, -offset) else {
            break;
        };
        let (stored, _, _) =
            db.compute_stored_day_totals_excluding(&d, engine.active_session_id())?;
        let (live, _, _) = engine.active_contribution_for_date(&d);
        let total = stored + live;
        if total >= 60_000 {
            streak += 1;
        } else if offset == 0 {
            // Today hasn't reached 1 min yet — still check yesterday for active streak
            continue;
        } else {
            break;
        }
    }
    Ok(streak)
}
