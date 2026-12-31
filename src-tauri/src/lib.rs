pub mod analytics;
pub mod commands;
pub mod db;
pub mod engine;
pub mod models;
pub mod time_util;
pub mod win_system;

use db::Database;
use engine::{StudyEngine, SystemClock};
use models::{AppSettings, TimerSnapshot, TimerStatus};
use parking_lot::Mutex;
use std::sync::Arc;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use win_system::PowerEvent;

pub struct AppState {
    pub engine: Mutex<StudyEngine>,
    pub db: Mutex<Database>,
}

pub fn format_hm(ms: i64) -> String {
    let total_secs = (ms.max(0)) / 1000;
    let h = total_secs / 3600;
    let m = (total_secs % 3600) / 60;
    let s = total_secs % 60;
    if h > 0 {
        format!("{h:02}:{m:02}:{s:02}")
    } else {
        format!("{m:02}:{s:02}")
    }
}

pub fn update_tray_tooltip(app: &AppHandle, snap: &TimerSnapshot) {
    if let Some(tray) = app.tray_by_id("axiom-tray") {
        let tip = match snap.status {
            TimerStatus::Running => format!(
                "Axiom — Đang học {} · Hôm nay {}",
                format_hm(snap.live_session_study_ms),
                format_hm(snap.live_today_study_ms)
            ),
            TimerStatus::Paused => format!(
                "Axiom — Tạm dừng {} · Hôm nay {}",
                format_hm(snap.live_session_study_ms),
                format_hm(snap.live_today_study_ms)
            ),
            TimerStatus::Idle => format!(
                "Axiom — Sẵn sàng · Hôm nay {}",
                format_hm(snap.live_today_study_ms)
            ),
        };
        let _ = tray.set_tooltip(Some(tip));
    }
}

pub fn emit_all_updates(app: &AppHandle, snap: &TimerSnapshot) {
    let _ = app.emit("axiom://timer-updated", snap);
    let _ = app.emit("axiom://data-changed", snap.server_now_ms);
    update_tray_tooltip(app, snap);
}

pub fn toggle_mini_window_inner(app: &AppHandle) -> bool {
    if let Some(win) = app.get_webview_window("mini") {
        let visible = win.is_visible().unwrap_or(false);
        if visible {
            let _ = win.hide();
            return false;
        } else {
            let _ = win.show();
            let _ = win.set_always_on_top(true);
            return true;
        }
    }
    false
}

pub fn reregister_shortcuts(app: &AppHandle, settings: &AppSettings) -> Vec<String> {
    let mut warnings = Vec::new();
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();

    let bindings = [
        ("toggle", settings.hotkey_toggle.trim().to_string()),
        ("stop", settings.hotkey_stop.trim().to_string()),
        ("mini", settings.hotkey_mini.trim().to_string()),
        ("show", settings.hotkey_show.trim().to_string()),
    ];

    for (action, accel) in bindings {
        if accel.is_empty() {
            continue;
        }
        let action_owned = action.to_string();
        let res = gs.on_shortcut(accel.as_str(), move |app_handle, _shortcut, event| {
            if event.state != ShortcutState::Pressed {
                return;
            }
            match action_owned.as_str() {
                "toggle" => {
                    let state = app_handle.state::<AppState>();
                    let snap = {
                        let mut engine = state.engine.lock();
                        let mut db = state.db.lock();
                        let def_subj = db.get_settings().ok().and_then(|s| s.default_subject_id);
                        engine.toggle_start_pause(&mut db, def_subj).ok()
                    };
                    if let Some(s) = snap {
                        emit_all_updates(app_handle, &s);
                    }
                }
                "stop" => {
                    let state = app_handle.state::<AppState>();
                    let snap = {
                        let mut engine = state.engine.lock();
                        let mut db = state.db.lock();
                        engine.stop(&mut db, "user_stop", None, None).ok().map(|r| r.1)
                    };
                    if let Some(s) = snap {
                        emit_all_updates(app_handle, &s);
                    }
                }
                "mini" => {
                    toggle_mini_window_inner(app_handle);
                }
                "show" => {
                    if let Some(win) = app_handle.get_webview_window("main") {
                        let vis = win.is_visible().unwrap_or(false);
                        let focused = win.is_focused().unwrap_or(false);
                        if vis && focused {
                            let _ = win.hide();
                        } else {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                }
                _ => {}
            }
        });
        if let Err(e) = res {
            warnings.push(format!("Không thể đăng ký phím tắt '{accel}': {e}"));
        }
    }
    warnings
}

fn setup_tray(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let toggle_i = MenuItem::with_id(app, "tray_toggle", "Bắt đầu / Tạm dừng học", true, None::<&str>)?;
    let stop_i = MenuItem::with_id(app, "tray_stop", "Kết thúc & lưu phiên", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let mini_i = MenuItem::with_id(app, "tray_mini", "Cửa sổ Mini nổi", true, None::<&str>)?;
    let open_i = MenuItem::with_id(app, "tray_open", "Mở Axiom", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_i = MenuItem::with_id(app, "tray_quit", "Thoát hoàn toàn", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&toggle_i, &stop_i, &sep1, &mini_i, &open_i, &sep2, &quit_i])?;

    let mut builder = TrayIconBuilder::with_id("axiom-tray")
        .menu(&menu)
        .tooltip("Axiom — Personal Study & Performance OS")
        .show_menu_on_left_click(false)
        .on_menu_event(|app_handle, event| match event.id.as_ref() {
            "tray_toggle" => {
                let state = app_handle.state::<AppState>();
                let snap = {
                    let mut engine = state.engine.lock();
                    let mut db = state.db.lock();
                    let def_subj = db.get_settings().ok().and_then(|s| s.default_subject_id);
                    engine.toggle_start_pause(&mut db, def_subj).ok()
                };
                if let Some(s) = snap {
                    emit_all_updates(app_handle, &s);
                }
            }
            "tray_stop" => {
                let state = app_handle.state::<AppState>();
                let snap = {
                    let mut engine = state.engine.lock();
                    let mut db = state.db.lock();
                    engine.stop(&mut db, "user_stop", None, None).ok().map(|r| r.1)
                };
                if let Some(s) = snap {
                    emit_all_updates(app_handle, &s);
                }
            }
            "tray_mini" => {
                toggle_mini_window_inner(app_handle);
            }
            "tray_open" => {
                if let Some(win) = app_handle.get_webview_window("main") {
                    let _ = win.unminimize();
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }
            "tray_quit" => {
                let state = app_handle.state::<AppState>();
                {
                    let mut engine = state.engine.lock();
                    let mut db = state.db.lock();
                    let _ = engine.stop(&mut db, "user_stop", None, None);
                }
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app_handle = tray.app_handle();
                if let Some(win) = app_handle.get_webview_window("main") {
                    let _ = win.unminimize();
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

fn spawn_background_services(app: AppHandle) {
    // 1) Win32 Power & Shutdown Monitor (Sleep / Hibernate / Shutdown / Logoff)
    let app_power = app.clone();
    win_system::start_power_monitor(Arc::new(move |ev| {
        let state = app_power.state::<AppState>();
        match ev {
            PowerEvent::Suspend => {
                let snap = {
                    let mut engine = state.engine.lock();
                    let mut db = state.db.lock();
                    let _ = engine.handle_system_suspend(&mut db);
                    engine.snapshot(&db).ok()
                };
                if let Some(s) = snap {
                    emit_all_updates(&app_power, &s);
                }
            }
            PowerEvent::Shutdown => {
                let mut engine = state.engine.lock();
                let mut db = state.db.lock();
                let _ = engine.handle_system_shutdown(&mut db);
            }
            PowerEvent::Resume => {
                let snap = {
                    let mut engine = state.engine.lock();
                    let mut db = state.db.lock();
                    let _ = engine.heartbeat_tick(&mut db);
                    engine.snapshot(&db).ok()
                };
                if let Some(s) = snap {
                    emit_all_updates(&app_power, &s);
                }
            }
        }
    }));

    // 2) Low-footprint Rust Watchdog Thread (5-second WAL checkpoint + sleep-gap + midnight + tray sync)
    let app_watch = app.clone();
    std::thread::Builder::new()
        .name("axiom-watchdog".to_string())
        .spawn(move || loop {
            std::thread::sleep(Duration::from_secs(5));
            let state = app_watch.state::<AppState>();
            let (changed, snap_opt) = {
                let mut engine = state.engine.lock();
                let mut db = state.db.lock();
                let ch = engine.heartbeat_tick(&mut db).unwrap_or(false);
                let sn = engine.snapshot(&db).ok();
                (ch, sn)
            };
            if let Some(snap) = snap_opt {
                update_tray_tooltip(&app_watch, &snap);
                if changed || snap.status != TimerStatus::Idle {
                    let _ = app_watch.emit("axiom://timer-updated", &snap);
                }
                if changed {
                    let _ = app_watch.emit("axiom://data-changed", snap.server_now_ms);
                }
            }
        })
        .ok();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut db = Database::open_default().expect("Không thể khởi tạo cơ sở dữ liệu Axiom");
    let mut engine = StudyEngine::new(Arc::new(SystemClock));
    let _ = engine.recover_on_startup(&mut db);
    let initial_settings = db.get_settings().unwrap_or_default();
    let initial_snap = engine.snapshot(&db).ok();

    let launched_minimized = std::env::args().any(|a| a == "--minimized")
        || (initial_settings.autostart_enabled
            && initial_settings.autostart_minimized
            && std::env::args().any(|a| a == "--autostart"));

    let state = AppState {
        engine: Mutex::new(engine),
        db: Mutex::new(db),
    };

    tauri::Builder::default()
        .manage(state)
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let handle = app.handle().clone();
            setup_tray(&handle)?;
            if let Some(ref s) = initial_snap {
                update_tray_tooltip(&handle, s);
            }
            let _ = reregister_shortcuts(&handle, &initial_settings);
            spawn_background_services(handle.clone());

            if let Some(win) = app.get_webview_window("main") {
                #[cfg(windows)]
                if let Ok(hwnd) = win.hwnd() {
                    let is_dark = initial_settings.theme != "light";
                    win_system::apply_native_window_chrome(hwnd.0 as isize, is_dark);
                }
                if launched_minimized {
                    let _ = win.hide();
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let label = window.label();
                if label == "mini" {
                    api.prevent_close();
                    let _ = window.hide();
                } else if label == "main" {
                    let state = window.app_handle().state::<AppState>();
                    let minimize_to_tray = state
                        .db
                        .lock()
                        .get_settings()
                        .map(|s| s.minimize_to_tray)
                        .unwrap_or(true);
                    if minimize_to_tray {
                        api.prevent_close();
                        let _ = window.hide();
                    } else {
                        let mut engine = state.engine.lock();
                        let mut db = state.db.lock();
                        let _ = engine.stop(&mut db, "user_stop", None, None);
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_dashboard_bundle,
            commands::get_timer_snapshot,
            commands::timer_start,
            commands::timer_pause,
            commands::timer_resume,
            commands::timer_toggle,
            commands::timer_stop,
            commands::timer_update_context,
            commands::timer_resolve_idle,
            commands::timer_dismiss_recovery,
            commands::list_subjects,
            commands::create_subject,
            commands::update_subject,
            commands::delete_subject,
            commands::list_sessions,
            commands::save_session,
            commands::delete_session,
            commands::list_evaluation_standards,
            commands::save_evaluation_standard,
            commands::set_active_standard,
            commands::delete_evaluation_standard,
            commands::list_tasks,
            commands::save_task,
            commands::toggle_task_complete,
            commands::delete_task,
            commands::add_subtask,
            commands::toggle_subtask,
            commands::delete_subtask,
            commands::list_time_blocks,
            commands::save_time_block,
            commands::delete_time_block,
            commands::list_countdowns,
            commands::save_countdown,
            commands::delete_countdown,
            commands::get_daily_record,
            commands::save_daily_record,
            commands::get_weekly_review,
            commands::save_weekly_review,
            commands::get_analytics_report,
            commands::get_year_heatmap,
            commands::get_settings,
            commands::save_settings,
            commands::toggle_mini_window,
            commands::show_main_window,
            commands::get_storage_info,
            commands::list_system_logs,
            commands::create_quick_backup,
            commands::export_backup_to_path,
            commands::restore_backup_from_path,
            commands::export_sessions_csv_to_path,
        ])
        .run(tauri::generate_context!())
        .expect("Lỗi khi khởi chạy ứng dụng Axiom");
}

#[cfg(test)]
mod shortcut_tests {
    use crate::models::AppSettings;
    use std::str::FromStr;
    use tauri_plugin_global_shortcut::Shortcut;

    #[test]
    fn test_default_global_shortcuts_parse_cleanly() {
        let defaults = AppSettings::default();
        for s in [
            &defaults.hotkey_toggle,
            &defaults.hotkey_stop,
            &defaults.hotkey_mini,
            &defaults.hotkey_show,
        ] {
            Shortcut::from_str(s).unwrap_or_else(|e| panic!("Shortcut '{s}' failed to parse: {e}"));
        }
    }
}
