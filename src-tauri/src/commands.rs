use crate::analytics;
use crate::models::*;
use crate::time_util;
use crate::{
    emit_all_updates, emit_timer_only, reregister_shortcuts, toggle_mini_window_inner, AppState,
};
use std::fs;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt;

// ============================================================================
// TIMER & DASHBOARD COMMANDS
// ============================================================================

#[tauri::command]
pub fn get_dashboard_bundle(state: State<'_, AppState>) -> Result<DashboardBundle, String> {
    let engine = state.engine.lock();
    let db = state.db.lock();

    let timer = engine.snapshot(&db)?;
    let today = timer.today_date.clone();
    let today_eval = db.evaluate_day(&today, timer.live_today_study_ms, timer.live_today_rest_ms)?;
    let active_standard = db.resolve_live_standard_for_date(&today)?;
    let daily_record = db.get_daily_record(&today)?;
    let today_sessions = db.list_sessions_for_date(&today)?;

    // Recent 7 days (6 days ago -> today)
    let start_7 = time_util::add_days(&today, -6).unwrap_or_else(|| today.clone());
    let report_7 = analytics::compute_analytics_report(&db, &engine, &start_7, &today, None)?;

    let all_tasks = db.list_tasks()?;
    let today_tasks: Vec<Task> = all_tasks
        .into_iter()
        .filter(|t| {
            if t.status == "done" {
                // Keep tasks completed today for satisfaction & undo
                t.completed_at_ms
                    .map(|ms| time_util::local_date_from_ms(ms) == today)
                    .unwrap_or(false)
            } else {
                let due_hit = t
                    .due_date
                    .as_deref()
                    .map(|d| d <= today.as_str())
                    .unwrap_or(false);
                let sched_hit = t
                    .scheduled_date
                    .as_deref()
                    .map(|d| d <= today.as_str())
                    .unwrap_or(false);
                due_hit || sched_hit || (t.scheduled_date.is_none() && t.due_date.is_none() && t.priority >= 3)
            }
        })
        .collect();

    let pinned_countdowns: Vec<Countdown> = db
        .list_countdowns()?
        .into_iter()
        .filter(|c| c.pinned && c.target_date >= today)
        .take(4)
        .collect();

    Ok(DashboardBundle {
        timer,
        today_eval,
        recent_7_days: report_7.daily_points,
        today_sessions,
        today_tasks,
        pinned_countdowns,
        daily_record,
        active_standard,
    })
}

#[tauri::command]
pub fn get_timer_snapshot(state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    let engine = state.engine.lock();
    let db = state.db.lock();
    engine.snapshot(&db)
}

#[tauri::command]
pub fn timer_start(
    app: AppHandle,
    state: State<'_, AppState>,
    subject_id: Option<String>,
    task_id: Option<String>,
) -> Result<TimerSnapshot, String> {
    let (snap, open_mini) = {
        let mut engine = state.engine.lock();
        let mut db = state.db.lock();
        let settings = db.get_settings().unwrap_or_default();
        let effective_subj = subject_id.or(settings.default_subject_id.clone());
        let s = engine.start(&mut db, effective_subj, task_id)?;
        (s, settings.open_mini_on_start)
    };
    if open_mini {
        if let Some(win) = app.get_webview_window("mini") {
            let _ = win.show();
        }
    }
    emit_timer_only(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn timer_pause(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    let snap = {
        let mut engine = state.engine.lock();
        let mut db = state.db.lock();
        engine.pause(&mut db)?
    };
    emit_timer_only(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn timer_resume(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    let snap = {
        let mut engine = state.engine.lock();
        let mut db = state.db.lock();
        engine.resume(&mut db)?
    };
    emit_timer_only(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn timer_toggle(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    let snap = {
        let mut engine = state.engine.lock();
        let mut db = state.db.lock();
        let default_subj = db.get_settings().ok().and_then(|s| s.default_subject_id);
        engine.toggle_start_pause(&mut db, default_subj)?
    };
    emit_timer_only(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn timer_stop(
    app: AppHandle,
    state: State<'_, AppState>,
    quality_rating: Option<i32>,
    note: Option<String>,
) -> Result<(Option<StudySession>, TimerSnapshot), String> {
    let res = {
        let mut engine = state.engine.lock();
        let mut db = state.db.lock();
        engine.stop(&mut db, "user_stop", quality_rating, note)?
    };
    emit_all_updates(&app, &res.1);
    Ok(res)
}

#[tauri::command]
pub fn timer_update_context(
    app: AppHandle,
    state: State<'_, AppState>,
    subject_id: Option<String>,
    task_id: Option<String>,
) -> Result<TimerSnapshot, String> {
    let snap = {
        let mut engine = state.engine.lock();
        let mut db = state.db.lock();
        engine.update_active_context(&mut db, subject_id, task_id)?
    };
    emit_timer_only(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn timer_update_note(
    app: AppHandle,
    state: State<'_, AppState>,
    note: String,
) -> Result<TimerSnapshot, String> {
    let snap = {
        let mut engine = state.engine.lock();
        let mut db = state.db.lock();
        engine.update_active_note(&mut db, note)?
    };
    let _ = app.emit("axiom://timer-updated", &snap);
    Ok(snap)
}

#[tauri::command]
pub fn timer_resolve_idle(
    app: AppHandle,
    state: State<'_, AppState>,
    action: String,
) -> Result<TimerSnapshot, String> {
    let snap = {
        let mut engine = state.engine.lock();
        let mut db = state.db.lock();
        engine.resolve_idle_window(&mut db, &action)?
    };
    emit_all_updates(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn timer_dismiss_recovery(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<TimerSnapshot, String> {
    let snap = {
        let mut engine = state.engine.lock();
        let db = state.db.lock();
        engine.dismiss_recovery();
        engine.snapshot(&db)?
    };
    emit_timer_only(&app, &snap);
    Ok(snap)
}

// ============================================================================
// SUBJECTS
// ============================================================================

#[tauri::command]
pub fn list_subjects(
    state: State<'_, AppState>,
    include_archived: Option<bool>,
) -> Result<Vec<Subject>, String> {
    let db = state.db.lock();
    db.list_subjects(include_archived.unwrap_or(false))
}

#[tauri::command]
pub fn create_subject(
    app: AppHandle,
    state: State<'_, AppState>,
    input: CreateSubjectInput,
) -> Result<Subject, String> {
    let subj = {
        let db = state.db.lock();
        db.create_subject(input)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(subj)
}

#[tauri::command]
pub fn update_subject(
    app: AppHandle,
    state: State<'_, AppState>,
    input: UpdateSubjectInput,
) -> Result<Subject, String> {
    let subj = {
        let db = state.db.lock();
        db.update_subject(input)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(subj)
}

#[tauri::command]
pub fn delete_subject(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let db = state.db.lock();
        db.delete_subject(&id)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

// ============================================================================
// STUDY SESSIONS
// ============================================================================

#[tauri::command]
pub fn list_sessions(
    state: State<'_, AppState>,
    start_date: String,
    end_date: String,
    subject_id: Option<String>,
) -> Result<Vec<StudySession>, String> {
    let db = state.db.lock();
    let (s_ms, _) = time_util::local_day_bounds_ms(&start_date)
        .ok_or_else(|| "Ngày bắt đầu không hợp lệ".to_string())?;
    let (_, e_ms) = time_util::local_day_bounds_ms(&end_date)
        .ok_or_else(|| "Ngày kết thúc không hợp lệ".to_string())?;
    db.list_sessions_in_ms_range(s_ms, e_ms, subject_id.as_deref())
}

#[tauri::command]
pub fn save_session(
    app: AppHandle,
    state: State<'_, AppState>,
    input: SaveSessionInput,
) -> Result<StudySession, String> {
    let sess = {
        let mut db = state.db.lock();
        db.save_manual_or_edit_session(input)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(sess)
}

#[tauri::command]
pub fn delete_session(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let db = state.db.lock();
        db.delete_session(&id)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

#[tauri::command]
pub fn patch_session_feedback(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    quality_rating: Option<i32>,
    note: Option<String>,
) -> Result<(), String> {
    {
        let db = state.db.lock();
        db.patch_session_feedback(&id, quality_rating, note)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

#[tauri::command]
pub fn get_day_detail(
    state: State<'_, AppState>,
    date: String,
) -> Result<DayDetailBundle, String> {
    let engine = state.engine.lock();
    let db = state.db.lock();
    let (stored_study, stored_rest, _) =
        db.compute_stored_day_totals_excluding(&date, engine.active_session_id())?;
    let (live_study, live_rest, _) = engine.active_contribution_for_date(&date);
    let eval = db.evaluate_day(&date, stored_study + live_study, stored_rest + live_rest)?;
    let sessions = db.list_sessions_for_date(&date)?;
    let daily_record = db.get_daily_record(&date)?;
    let time_blocks = db.list_time_blocks_for_range(&date, &date)?;
    Ok(DayDetailBundle {
        date,
        eval,
        sessions,
        daily_record,
        time_blocks,
    })
}

// ============================================================================
// EVALUATION STANDARDS
// ============================================================================

#[tauri::command]
pub fn list_evaluation_standards(
    state: State<'_, AppState>,
) -> Result<Vec<EvaluationStandard>, String> {
    let db = state.db.lock();
    db.list_evaluation_standards()
}

#[tauri::command]
pub fn save_evaluation_standard(
    app: AppHandle,
    state: State<'_, AppState>,
    input: SaveStandardInput,
) -> Result<EvaluationStandard, String> {
    let std = {
        let mut db = state.db.lock();
        db.save_evaluation_standard(input)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(std)
}

#[tauri::command]
pub fn set_active_standard(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let mut db = state.db.lock();
        db.set_active_standard(&id)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

#[tauri::command]
pub fn delete_evaluation_standard(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let mut db = state.db.lock();
        db.delete_evaluation_standard(&id)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

// ============================================================================
// PLANNER: TASKS, SUBTASKS, TIME BLOCKS, COUNTDOWNS, DAILY & WEEKLY REVIEWS
// ============================================================================

#[tauri::command]
pub fn list_tasks(state: State<'_, AppState>) -> Result<Vec<Task>, String> {
    let db = state.db.lock();
    db.list_tasks()
}

#[tauri::command]
pub fn save_task(
    app: AppHandle,
    state: State<'_, AppState>,
    input: SaveTaskInput,
) -> Result<Task, String> {
    let task = {
        let db = state.db.lock();
        db.save_task(input)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(task)
}

#[tauri::command]
pub fn toggle_task_complete(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<Task>, String> {
    let tasks = {
        let db = state.db.lock();
        db.toggle_task_complete(&id)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(tasks)
}

#[tauri::command]
pub fn delete_task(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let db = state.db.lock();
        db.delete_task(&id)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

#[tauri::command]
pub fn add_subtask(
    app: AppHandle,
    state: State<'_, AppState>,
    task_id: String,
    title: String,
) -> Result<Subtask, String> {
    let st = {
        let db = state.db.lock();
        db.add_subtask(&task_id, &title)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(st)
}

#[tauri::command]
pub fn toggle_subtask(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let db = state.db.lock();
        db.toggle_subtask(&id)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

#[tauri::command]
pub fn delete_subtask(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let db = state.db.lock();
        db.delete_subtask(&id)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

#[tauri::command]
pub fn list_time_blocks(
    state: State<'_, AppState>,
    start_date: String,
    end_date: String,
) -> Result<Vec<TimeBlock>, String> {
    let db = state.db.lock();
    db.list_time_blocks_for_range(&start_date, &end_date)
}

#[tauri::command]
pub fn save_time_block(
    app: AppHandle,
    state: State<'_, AppState>,
    input: SaveTimeBlockInput,
) -> Result<TimeBlock, String> {
    let tb = {
        let db = state.db.lock();
        db.save_time_block(input)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(tb)
}

#[tauri::command]
pub fn delete_time_block(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let db = state.db.lock();
        db.delete_time_block(&id)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

#[tauri::command]
pub fn list_countdowns(state: State<'_, AppState>) -> Result<Vec<Countdown>, String> {
    let db = state.db.lock();
    db.list_countdowns()
}

#[tauri::command]
pub fn save_countdown(
    app: AppHandle,
    state: State<'_, AppState>,
    input: SaveCountdownInput,
) -> Result<Countdown, String> {
    let c = {
        let db = state.db.lock();
        db.save_countdown(input)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(c)
}

#[tauri::command]
pub fn delete_countdown(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    {
        let db = state.db.lock();
        db.delete_countdown(&id)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

#[tauri::command]
pub fn get_daily_record(state: State<'_, AppState>, date: String) -> Result<DailyRecord, String> {
    let db = state.db.lock();
    db.get_daily_record(&date)
}

#[tauri::command]
pub fn save_daily_record(
    app: AppHandle,
    state: State<'_, AppState>,
    input: SaveDailyRecordInput,
) -> Result<DailyRecord, String> {
    let rec = {
        let db = state.db.lock();
        db.save_daily_record(input)?
    };
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(rec)
}

#[tauri::command]
pub fn get_weekly_review(
    state: State<'_, AppState>,
    week_start: String,
) -> Result<WeeklyReview, String> {
    let db = state.db.lock();
    db.get_weekly_review(&week_start)
}

#[tauri::command]
pub fn save_weekly_review(
    state: State<'_, AppState>,
    input: SaveWeeklyReviewInput,
) -> Result<WeeklyReview, String> {
    let db = state.db.lock();
    db.save_weekly_review(input)
}

// ============================================================================
// ANALYTICS
// ============================================================================

#[tauri::command]
pub fn get_analytics_report(
    state: State<'_, AppState>,
    start_date: String,
    end_date: String,
    subject_id: Option<String>,
) -> Result<AnalyticsReport, String> {
    let engine = state.engine.lock();
    let db = state.db.lock();
    analytics::compute_analytics_report(&db, &engine, &start_date, &end_date, subject_id.as_deref())
}

#[tauri::command]
pub fn get_year_heatmap(
    state: State<'_, AppState>,
    year: i32,
) -> Result<Vec<HeatmapDay>, String> {
    let engine = state.engine.lock();
    let db = state.db.lock();
    analytics::compute_year_heatmap(&db, &engine, year)
}

// ============================================================================
// SETTINGS, WINDOW CONTROL, SHORTCUTS, BACKUP & EXPORT
// ============================================================================

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let db = state.db.lock();
    db.get_settings()
}

#[tauri::command]
pub fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<Vec<String>, String> {
    {
        let db = state.db.lock();
        db.save_settings(&settings)?;
    }

    // Apply Windows autostart setting cleanly
    let autolaunch = app.autolaunch();
    if settings.autostart_enabled {
        let _ = autolaunch.enable();
    } else {
        let _ = autolaunch.disable();
    }

    // Re-register global hotkeys and return any conflicts gracefully
    let warnings = reregister_shortcuts(&app, &settings);

    #[cfg(windows)]
    if let Some(win) = app.get_webview_window("main") {
        let is_dark = settings.theme == "dark";
        let bg = if is_dark {
            tauri::window::Color(15, 23, 34, 255)
        } else {
            tauri::window::Color(242, 248, 253, 255)
        };
        let _ = win.set_background_color(Some(bg));
        if let Ok(hwnd) = win.hwnd() {
            crate::win_system::apply_native_window_chrome(hwnd.0 as isize, is_dark);
        }
    }

    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(warnings)
}

#[tauri::command]
pub fn toggle_mini_window(app: AppHandle) -> Result<bool, String> {
    Ok(toggle_mini_window_inner(&app))
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
    Ok(())
}

#[tauri::command]
pub fn get_storage_info(state: State<'_, AppState>) -> Result<StorageInfo, String> {
    let db = state.db.lock();
    db.get_storage_info()
}

#[tauri::command]
pub fn list_system_logs(
    state: State<'_, AppState>,
    limit: Option<i64>,
) -> Result<Vec<SystemLogEntry>, String> {
    let db = state.db.lock();
    db.list_system_logs(limit.unwrap_or(50))
}

#[tauri::command]
pub fn create_quick_backup(state: State<'_, AppState>) -> Result<String, String> {
    let db = state.db.lock();
    let path = db.create_auto_backup_file("manual")?;
    db.log_system_event("backup_created", &format!("Tạo bản sao lưu tại {}", path.display()));
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn export_backup_to_path(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let db = state.db.lock();
    let payload = db.build_backup_payload()?;
    let json = serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| format!("Không thể ghi tệp sao lưu: {e}"))?;
    db.log_system_event("backup_exported", &format!("Xuất JSON tại {path}"));
    Ok(())
}

#[tauri::command]
pub fn restore_backup_from_path(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<(), String> {
    let content =
        fs::read_to_string(&path).map_err(|e| format!("Không thể đọc tệp sao lưu: {e}"))?;
    let payload: BackupPayload = serde_json::from_str(&content)
        .map_err(|e| format!("Tệp sao lưu không hợp lệ hoặc bị hỏng: {e}"))?;
    {
        let mut engine = state.engine.lock();
        let mut db = state.db.lock();
        // If timer is active during restore, stop cleanly first
        let _ = engine.stop(&mut db, "user_stop", None, None);
        db.restore_from_backup_payload(payload)?;
    }
    let snap = get_timer_snapshot(state)?;
    emit_all_updates(&app, &snap);
    Ok(())
}

#[tauri::command]
pub fn export_sessions_csv_to_path(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let db = state.db.lock();
    let csv = db.export_sessions_csv()?;
    fs::write(&path, csv).map_err(|e| format!("Không thể ghi tệp CSV: {e}"))?;
    db.log_system_event("csv_exported", &format!("Xuất CSV tại {path}"));
    Ok(())
}
