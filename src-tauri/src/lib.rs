pub mod analytics;
pub mod commands;
pub mod db;
pub mod engine;
pub mod models;
pub mod time_util;
pub mod win_system;

use db::Database;
use engine::{StudyEngine, SystemClock};
use models::{AppSettings, TimerSnapshot, TimerStatus, WindowBounds};
use parking_lot::Mutex;
use std::sync::Arc;
use std::time::Duration;
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::window::{Color, ProgressBarState, ProgressBarStatus};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use win_system::PowerEvent;

pub struct TrayControls {
    pub toggle_item: MenuItem<tauri::Wry>,
    pub stop_item: MenuItem<tauri::Wry>,
    pub icon_idle: Option<Image<'static>>,
    pub icon_running: Option<Image<'static>>,
    pub icon_paused: Option<Image<'static>>,
    pub last_status: Mutex<Option<TimerStatus>>,
}

pub struct AppState {
    pub engine: Mutex<StudyEngine>,
    pub db: Mutex<Database>,
    pub tray_controls: Mutex<Option<TrayControls>>,
    /// Buffered window bounds flushed periodically (zero disk I/O during drag/resize!)
    pub pending_bounds: Mutex<std::collections::HashMap<String, WindowBounds>>,
}

/// Composes a crisp circular status badge (amber beacon for Running, silver dot for Paused)
/// onto the bottom-right corner of the 32x32 RGBA tray icon.
fn badge_icon(base: &Image<'_>, dot_rgb: [u8; 3]) -> Image<'static> {
    let w = base.width();
    let h = base.height();
    let mut rgba = base.rgba().to_vec();
    let cx = (w as f32) * 0.77;
    let cy = (h as f32) * 0.77;
    let r_dot = (w as f32) * 0.19;
    let r_ring = (w as f32) * 0.27;
    for y in 0..h {
        for x in 0..w {
            let dx = (x as f32 + 0.5) - cx;
            let dy = (y as f32 + 0.5) - cy;
            let d = (dx * dx + dy * dy).sqrt();
            let idx = ((y * w + x) * 4) as usize;
            if idx + 3 >= rgba.len() {
                continue;
            }
            if d <= r_dot {
                rgba[idx] = dot_rgb[0];
                rgba[idx + 1] = dot_rgb[1];
                rgba[idx + 2] = dot_rgb[2];
                rgba[idx + 3] = 255;
            } else if d <= r_ring {
                // Dark crisp halo ring for instant legibility on both light and dark Windows taskbars
                rgba[idx] = 19;
                rgba[idx + 1] = 21;
                rgba[idx + 2] = 26;
                rgba[idx + 3] = 255;
            }
        }
    }
    Image::new_owned(rgba, w, h)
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

        // Update tray icon badge & dynamic menu labels ONLY when timer status actually transitions
        let state = app.state::<AppState>();
        let guard = state.tray_controls.lock();
        if let Some(ctrl) = guard.as_ref() {
            let mut last = ctrl.last_status.lock();
            if *last != Some(snap.status) {
                *last = Some(snap.status);
                let (toggle_lbl, stop_enabled, next_icon) = match snap.status {
                    TimerStatus::Running => ("Tạm dừng học", true, ctrl.icon_running.as_ref()),
                    TimerStatus::Paused => ("Tiếp tục học", true, ctrl.icon_paused.as_ref()),
                    TimerStatus::Idle => ("Bắt đầu học ngay", false, ctrl.icon_idle.as_ref()),
                };
                let _ = ctrl.toggle_item.set_text(toggle_lbl);
                let _ = ctrl.stop_item.set_enabled(stop_enabled);
                if let Some(ic) = next_icon {
                    let _ = tray.set_icon(Some(ic.clone()));
                }
            }
        }
    }

    // Sync Windows native Taskbar progress bar & Alt+Tab live window title
    if let Some(win) = app.get_webview_window("main") {
        match snap.status {
            TimerStatus::Running | TimerStatus::Paused => {
                let state = app.state::<AppState>();
                let ratio = {
                    let db = state.db.lock();
                    db.evaluate_day(&snap.today_date, snap.live_today_study_ms, snap.live_today_rest_ms)
                        .map(|ev| (ev.progress_ratio * 100.0).round().clamp(1.0, 100.0) as u64)
                        .unwrap_or(0)
                };
                if snap.status == TimerStatus::Running {
                    let _ = win.set_progress_bar(ProgressBarState {
                        status: Some(ProgressBarStatus::Normal),
                        progress: Some(ratio),
                    });
                    let _ = win.set_title(&format!(
                        "{} · Đang học — Axiom",
                        format_hm(snap.live_session_study_ms)
                    ));
                } else {
                    let _ = win.set_progress_bar(ProgressBarState {
                        status: Some(ProgressBarStatus::Paused),
                        progress: Some(ratio),
                    });
                    let _ = win.set_title(&format!(
                        "{} · Tạm dừng — Axiom",
                        format_hm(snap.live_session_study_ms)
                    ));
                }
            }
            TimerStatus::Idle => {
                let _ = win.set_progress_bar(ProgressBarState {
                    status: Some(ProgressBarStatus::None),
                    progress: None,
                });
                let _ = win.set_title("Axiom");
            }
        }
    }
}

/// Lightweight timer-only update: avoids triggering full multi-table SQLite refreshes
/// when only the running/paused state or active context changes.
pub fn emit_timer_only(app: &AppHandle, snap: &TimerSnapshot) {
    let _ = app.emit("axiom://timer-updated", snap);
    update_tray_tooltip(app, snap);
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

fn is_position_on_any_monitor(win: &tauri::WebviewWindow, x: i32, y: i32) -> bool {
    let Ok(monitors) = win.available_monitors() else {
        return false;
    };
    monitors.iter().any(|m| {
        let pos = m.position();
        let size = m.size();
        let left = pos.x - 100;
        let top = pos.y - 20;
        let right = pos.x + size.width as i32 - 80;
        let bottom = pos.y + size.height as i32 - 60;
        x >= left && x <= right && y >= top && y <= bottom
    })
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
                        emit_timer_only(app_handle, &s);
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

fn setup_tray(app: &AppHandle, autostart_enabled: bool) -> Result<(), Box<dyn std::error::Error>> {
    let toggle_i = MenuItem::with_id(app, "tray_toggle", "Bắt đầu / Tạm dừng học", true, None::<&str>)?;
    let stop_i = MenuItem::with_id(app, "tray_stop", "Kết thúc & lưu phiên", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let mini_i = MenuItem::with_id(app, "tray_mini", "Cửa sổ Mini nổi", true, None::<&str>)?;
    let open_i = MenuItem::with_id(app, "tray_open", "Mở Axiom", true, None::<&str>)?;
    let autostart_i = CheckMenuItem::with_id(
        app,
        "tray_autostart",
        "Mở cùng Windows",
        true,
        autostart_enabled,
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_i = MenuItem::with_id(app, "tray_quit", "Thoát hoàn toàn", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[&toggle_i, &stop_i, &sep1, &mini_i, &open_i, &autostart_i, &sep2, &quit_i],
    )?;

    let autostart_item_for_cb = autostart_i.clone();
    let mut builder = TrayIconBuilder::with_id("axiom-tray")
        .menu(&menu)
        .tooltip("Axiom — Personal Study & Performance OS")
        .show_menu_on_left_click(false)
        .on_menu_event(move |app_handle, event| match event.id.as_ref() {
            "tray_toggle" => {
                let state = app_handle.state::<AppState>();
                let snap = {
                    let mut engine = state.engine.lock();
                    let mut db = state.db.lock();
                    let def_subj = db.get_settings().ok().and_then(|s| s.default_subject_id);
                    engine.toggle_start_pause(&mut db, def_subj).ok()
                };
                if let Some(s) = snap {
                    emit_timer_only(app_handle, &s);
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
            "tray_autostart" => {
                let state = app_handle.state::<AppState>();
                let next_enabled = {
                    let db = state.db.lock();
                    let mut cfg = db.get_settings().unwrap_or_default();
                    cfg.autostart_enabled = !cfg.autostart_enabled;
                    cfg.autostart_minimized = false;
                    let _ = db.save_settings(&cfg);
                    cfg.autostart_enabled
                };
                let autolaunch = app_handle.autolaunch();
                if next_enabled {
                    let _ = autolaunch.enable();
                } else {
                    let _ = autolaunch.disable();
                }
                let _ = autostart_item_for_cb.set_checked(next_enabled);
                let _ = app_handle.emit("axiom://data-changed", time_util::now_utc_ms());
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

    let mut icon_idle: Option<Image<'static>> = None;
    let mut icon_running: Option<Image<'static>> = None;
    let mut icon_paused: Option<Image<'static>> = None;
    if let Some(icon) = app.default_window_icon() {
        let owned = Image::new_owned(icon.rgba().to_vec(), icon.width(), icon.height());
        icon_running = Some(badge_icon(&owned, [86, 204, 242])); // Luminous Water-Breathing sky-cyan beacon
        icon_paused = Some(badge_icon(&owned, [148, 178, 210])); // Mist-silver pause dot
        icon_idle = Some(owned.clone());
        builder = builder.icon(owned);
    }

    builder.build(app)?;
    let state = app.state::<AppState>();
    *state.tray_controls.lock() = Some(TrayControls {
        toggle_item: toggle_i,
        stop_item: stop_i,
        icon_idle,
        icon_running,
        icon_paused,
        last_status: Mutex::new(None),
    });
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
                // Flush any buffered window geometry changes cleanly in background
                let dirty_bounds: Vec<(String, WindowBounds)> =
                    state.pending_bounds.lock().drain().collect();
                for (lbl, b) in dirty_bounds {
                    db.save_window_bounds(&lbl, &b);
                }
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
    tauri::Builder::default()
        // CRITICAL: `single_instance` MUST be the very first plugin registered, and Database /
        // crash recovery MUST only run inside `.setup()` AFTER single-instance lock acquisition!
        // Otherwise launching a 2nd process (e.g. clicking Desktop shortcut while app is in tray)
        // would falsely "crash-recover" the still-running live session and double-count study hours!
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
            }
            if let Some(state) = app.try_state::<AppState>() {
                let snap_opt = {
                    let engine = state.engine.lock();
                    let db = state.db.lock();
                    engine.snapshot(&db).ok()
                };
                if let Some(snap) = snap_opt {
                    emit_timer_only(app, &snap);
                }
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let mut db =
                Database::open_default().expect("Không thể khởi tạo cơ sở dữ liệu Axiom");
            let mut engine = StudyEngine::new(Arc::new(SystemClock));
            let _ = engine.recover_on_startup(&mut db);
            let initial_settings = db.get_settings().unwrap_or_default();
            let initial_snap = engine.snapshot(&db).ok();

            let launched_minimized = std::env::args().any(|a| a == "--minimized")
                || (initial_settings.autostart_enabled
                    && initial_settings.autostart_minimized
                    && std::env::args().any(|a| a == "--autostart"));

            let main_bounds = db.get_window_bounds("main");
            let mini_bounds = db.get_window_bounds("mini");

            app.manage(AppState {
                engine: Mutex::new(engine),
                db: Mutex::new(db),
                tray_controls: Mutex::new(None),
                pending_bounds: Mutex::new(std::collections::HashMap::new()),
            });

            // Create WebView windows ONLY AFTER `AppState` is managed!
            // Guarantees zero race condition on fast warm relaunch (WebView2 can never invoke a
            // command before `AppState` exists, AND secondary single-instance launches never
            // waste time spawning a WebView2 process).
            let is_dark = initial_settings.theme == "dark";
            let bg = if is_dark {
                Color(11, 19, 43, 255) // #0B132B Ufotable Port-Gore Midnight
            } else {
                Color(244, 250, 255, 255) // #F4FAFF Pure Water-Mist Sky
            };

            let main_win = WebviewWindowBuilder::new(
                app,
                "main",
                WebviewUrl::App("index.html".into()),
            )
            .title("Axiom")
            .inner_size(1280.0, 820.0)
            .min_inner_size(900.0, 620.0)
            .center()
            .maximized(true)
            .decorations(false)
            .transparent(false)
            .resizable(true)
            .visible(false)
            .background_color(bg)
            .build()?;

            let mini_win = WebviewWindowBuilder::new(
                app,
                "mini",
                WebviewUrl::App("mini.html".into()),
            )
            .title("Axiom Mini")
            .inner_size(304.0, 74.0)
            .min_inner_size(260.0, 64.0)
            .max_inner_size(360.0, 88.0)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .visible(false)
            .build()?;

            let handle = app.handle().clone();
            setup_tray(&handle, initial_settings.autostart_enabled)?;
            if let Some(ref s) = initial_snap {
                update_tray_tooltip(&handle, s);
            }
            // Enforce Windows startup registration according to settings (default: enabled)
            let autolaunch = handle.autolaunch();
            if initial_settings.autostart_enabled {
                let _ = autolaunch.enable();
            } else {
                let _ = autolaunch.disable();
            }
            let _ = reregister_shortcuts(&handle, &initial_settings);
            spawn_background_services(handle.clone());

            if let Some(ref b) = main_bounds {
                if is_position_on_any_monitor(&main_win, b.x, b.y) {
                    if b.width >= 900 && b.height >= 620 {
                        let _ = main_win.set_size(PhysicalSize::new(b.width, b.height));
                    }
                    let _ = main_win.set_position(PhysicalPosition::new(b.x, b.y));
                }
            }
            #[cfg(windows)]
            if let Ok(hwnd) = main_win.hwnd() {
                win_system::apply_native_window_chrome(hwnd.0 as isize, is_dark);
            }
            if !launched_minimized {
                // Always open cleanly maximized on launch (zero small-window jump or wrong-theme flash!)
                let _ = main_win.maximize();
                let _ = main_win.show();
                let _ = main_win.set_focus();
            }

            if let Some(ref mb) = mini_bounds {
                if is_position_on_any_monitor(&mini_win, mb.x, mb.y) {
                    let _ = mini_win.set_position(PhysicalPosition::new(mb.x, mb.y));
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            match event {
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                    let label = window.label();
                    if (label == "main" || label == "mini")
                        && window.is_visible().unwrap_or(false)
                        && !window.is_minimized().unwrap_or(false)
                    {
                        if let (Ok(pos), Ok(size)) = (window.outer_position(), window.outer_size()) {
                            if size.width >= 200 && size.height >= 50 && pos.x > -10000 && pos.y > -10000 {
                                let bounds = WindowBounds {
                                    x: pos.x,
                                    y: pos.y,
                                    width: size.width,
                                    height: size.height,
                                    maximized: window.is_maximized().unwrap_or(false),
                                };
                                if let Some(state) = window.app_handle().try_state::<AppState>() {
                                    state.pending_bounds.lock().insert(label.to_string(), bounds);
                                }
                            }
                        }
                    }
                }
                WindowEvent::CloseRequested { api, .. } => {
                    let label = window.label();
                    if label == "mini" {
                        api.prevent_close();
                        let _ = window.hide();
                    } else if label == "main" {
                        let Some(state) = window.app_handle().try_state::<AppState>() else {
                            return;
                        };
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
                _ => {}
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
            commands::timer_update_note,
            commands::timer_resolve_idle,
            commands::timer_dismiss_recovery,
            commands::list_subjects,
            commands::create_subject,
            commands::update_subject,
            commands::delete_subject,
            commands::list_sessions,
            commands::save_session,
            commands::delete_session,
            commands::patch_session_feedback,
            commands::get_day_detail,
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
