use chrono::{Datelike, Days, Local, NaiveDate, NaiveTime, TimeZone, Utc};

pub fn now_utc_ms() -> i64 {
    Utc::now().timestamp_millis()
}

pub fn today_local_date() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

pub fn local_date_from_ms(utc_ms: i64) -> String {
    local_date_from_ms_tz(utc_ms, &Local)
}

pub fn local_date_from_ms_tz<Tz: TimeZone>(utc_ms: i64, tz: &Tz) -> String {
    match tz.timestamp_millis_opt(utc_ms).single() {
        Some(dt) => dt.date_naive().format("%Y-%m-%d").to_string(),
        None => Utc::now().format("%Y-%m-%d").to_string(),
    }
}

/// Returns (start_of_day_utc_ms, end_of_day_exclusive_utc_ms) for a YYYY-MM-DD local date.
pub fn local_day_bounds_ms(date_str: &str) -> Option<(i64, i64)> {
    local_day_bounds_ms_tz(date_str, &Local)
}

pub fn local_day_bounds_ms_tz<Tz: TimeZone>(date_str: &str, tz: &Tz) -> Option<(i64, i64)> {
    let date = NaiveDate::parse_from_str(date_str, "%Y-%m-%d").ok()?;
    let next_date = date.succ_opt()?;
    let start_naive = date.and_time(NaiveTime::MIN);
    let end_naive = next_date.and_time(NaiveTime::MIN);

    let start_dt = resolve_local_naive(start_naive, tz)?;
    let end_dt = resolve_local_naive(end_naive, tz)?;
    Some((start_dt.timestamp_millis(), end_dt.timestamp_millis()))
}

fn resolve_local_naive<Tz: TimeZone>(
    naive: chrono::NaiveDateTime,
    tz: &Tz,
) -> Option<chrono::DateTime<Tz>> {
    match tz.from_local_datetime(&naive) {
        chrono::LocalResult::Single(dt) => Some(dt),
        chrono::LocalResult::Ambiguous(earliest, _) => Some(earliest),
        chrono::LocalResult::None => {
            // DST spring-forward gap at midnight: advance 1 hour and retry
            let shifted = naive + chrono::Duration::hours(1);
            tz.from_local_datetime(&shifted).earliest()
        }
    }
}

/// Splits a UTC interval [start_ms, end_ms] across local calendar midnight boundaries.
/// Returns Vec<(YYYY-MM-DD, chunk_start_ms, chunk_end_ms)> whose durations sum exactly to end_ms - start_ms.
pub fn split_interval_by_local_day(start_ms: i64, end_ms: i64) -> Vec<(String, i64, i64)> {
    split_interval_by_day_tz(start_ms, end_ms, &Local)
}

pub fn split_interval_by_day_tz<Tz: TimeZone>(
    start_ms: i64,
    end_ms: i64,
    tz: &Tz,
) -> Vec<(String, i64, i64)> {
    if end_ms <= start_ms {
        return Vec::new();
    }
    let mut chunks = Vec::new();
    let mut cursor = start_ms;

    // Safety cap: 3660 iterations (10 years) to prevent infinite loops on malformed timestamps
    for _ in 0..3660 {
        if cursor >= end_ms {
            break;
        }
        let date_str = local_date_from_ms_tz(cursor, tz);
        let (_, day_end_ms) = match local_day_bounds_ms_tz(&date_str, tz) {
            Some(bounds) if bounds.1 > cursor => bounds,
            _ => {
                // Fallback: emit remainder on current date
                chunks.push((date_str, cursor, end_ms));
                break;
            }
        };
        let chunk_end = end_ms.min(day_end_ms);
        if chunk_end > cursor {
            chunks.push((date_str, cursor, chunk_end));
        }
        cursor = chunk_end;
    }

    chunks
}

/// Clips an interval [seg_start, seg_end] against [bound_start, bound_end] returning overlap ms.
pub fn overlap_ms(seg_start: i64, seg_end: i64, bound_start: i64, bound_end: i64) -> i64 {
    let s = seg_start.max(bound_start);
    let e = seg_end.min(bound_end);
    (e - s).max(0)
}

pub fn date_range_inclusive(start_date: &str, end_date: &str) -> Vec<String> {
    let Ok(mut cur) = NaiveDate::parse_from_str(start_date, "%Y-%m-%d") else {
        return Vec::new();
    };
    let Ok(end) = NaiveDate::parse_from_str(end_date, "%Y-%m-%d") else {
        return Vec::new();
    };
    if cur > end {
        return Vec::new();
    }
    let mut out = Vec::new();
    while cur <= end && out.len() < 2000 {
        out.push(cur.format("%Y-%m-%d").to_string());
        match cur.succ_opt() {
            Some(next) => cur = next,
            None => break,
        }
    }
    out
}

pub fn add_days(date_str: &str, delta: i64) -> Option<String> {
    let d = NaiveDate::parse_from_str(date_str, "%Y-%m-%d").ok()?;
    let result = if delta >= 0 {
        d.checked_add_days(Days::new(delta as u64))?
    } else {
        d.checked_sub_days(Days::new((-delta) as u64))?
    };
    Some(result.format("%Y-%m-%d").to_string())
}

pub fn next_recurrence_date(current_date: &str, recurrence: &str) -> Option<String> {
    let d = NaiveDate::parse_from_str(current_date, "%Y-%m-%d").ok()?;
    let next = match recurrence {
        "daily" => d.succ_opt()?,
        "weekdays" => {
            let mut candidate = d.succ_opt()?;
            while matches!(candidate.weekday(), chrono::Weekday::Sat | chrono::Weekday::Sun) {
                candidate = candidate.succ_opt()?;
            }
            candidate
        }
        "weekly" => d.checked_add_days(Days::new(7))?,
        "monthly" => {
            let (year, month) = if d.month() == 12 {
                (d.year() + 1, 1)
            } else {
                (d.year(), d.month() + 1)
            };
            // Clamp day to end of target month (e.g. Jan 31 -> Feb 28/29)
            let mut day = d.day();
            loop {
                if let Some(valid) = NaiveDate::from_ymd_opt(year, month, day) {
                    break valid;
                }
                if day <= 1 {
                    return None;
                }
                day -= 1;
            }
        }
        _ => return None,
    };
    Some(next.format("%Y-%m-%d").to_string())
}

pub fn monday_of_week(date_str: &str) -> Option<String> {
    let d = NaiveDate::parse_from_str(date_str, "%Y-%m-%d").ok()?;
    let days_from_mon = d.weekday().num_days_from_monday() as u64;
    let mon = d.checked_sub_days(Days::new(days_from_mon))?;
    Some(mon.format("%Y-%m-%d").to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    #[test]
    fn test_midnight_split_exact_sum() {
        let tz = FixedOffset::east_opt(7 * 3600).unwrap(); // UTC+7 (Vietnam)
        // 2026-05-10 23:10:00+07:00 to 2026-05-11 01:25:00+07:00
        let start = tz
            .with_ymd_and_hms(2026, 5, 10, 23, 10, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let end = tz
            .with_ymd_and_hms(2026, 5, 11, 1, 25, 0)
            .single()
            .unwrap()
            .timestamp_millis();

        let chunks = split_interval_by_day_tz(start, end, &tz);
        assert_eq!(chunks.len(), 2);
        assert_eq!(chunks[0].0, "2026-05-10");
        assert_eq!(chunks[0].2 - chunks[0].1, 50 * 60 * 1000);
        assert_eq!(chunks[1].0, "2026-05-11");
        assert_eq!(chunks[1].2 - chunks[1].1, 85 * 60 * 1000);
        assert_eq!(
            chunks.iter().map(|c| c.2 - c.1).sum::<i64>(),
            end - start
        );
    }

    #[test]
    fn test_multi_day_midnight_split() {
        let tz = FixedOffset::east_opt(7 * 3600).unwrap();
        let start = tz
            .with_ymd_and_hms(2026, 12, 31, 22, 0, 0)
            .single()
            .unwrap()
            .timestamp_millis();
        let end = tz
            .with_ymd_and_hms(2027, 1, 2, 3, 30, 0)
            .single()
            .unwrap()
            .timestamp_millis();

        let chunks = split_interval_by_day_tz(start, end, &tz);
        assert_eq!(chunks.len(), 3);
        assert_eq!(chunks[0].0, "2026-12-31");
        assert_eq!(chunks[0].2 - chunks[0].1, 2 * 3600 * 1000);
        assert_eq!(chunks[1].0, "2027-01-01");
        assert_eq!(chunks[1].2 - chunks[1].1, 24 * 3600 * 1000);
        assert_eq!(chunks[2].0, "2027-01-02");
        assert_eq!(chunks[2].2 - chunks[2].1, (3 * 60 + 30) * 60 * 1000);
    }

    #[test]
    fn test_monthly_recurrence_clamps_end_of_month() {
        assert_eq!(
            next_recurrence_date("2026-01-31", "monthly"),
            Some("2026-02-28".to_string())
        );
        assert_eq!(
            next_recurrence_date("2026-12-15", "monthly"),
            Some("2027-01-15".to_string())
        );
    }

    #[test]
    fn test_weekdays_recurrence_skips_weekend() {
        // 2026-05-08 is Friday
        assert_eq!(
            next_recurrence_date("2026-05-08", "weekdays"),
            Some("2026-05-11".to_string())
        );
    }
}
