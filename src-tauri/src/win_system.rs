use std::sync::Arc;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PowerEvent {
    Suspend,
    Resume,
    Shutdown,
}

/// Returns unbiased interrupt time in 100-nanosecond ticks.
/// On Windows, `QueryUnbiasedInterruptTime` is strictly monotonic, immune to system clock changes,
/// AND automatically pauses during Windows Sleep / Hibernate / Modern Standby.
#[cfg(windows)]
pub fn query_unbiased_interrupt_time_100ns() -> u64 {
    let mut time: u64 = 0;
    unsafe {
        if windows_sys::Win32::System::WindowsProgramming::QueryUnbiasedInterruptTime(&mut time) != 0
        {
            return time;
        }
    }
    0
}

#[cfg(not(windows))]
pub fn query_unbiased_interrupt_time_100ns() -> u64 {
    use std::sync::OnceLock;
    use std::time::Instant;
    static START: OnceLock<Instant> = OnceLock::new();
    let start = START.get_or_init(Instant::now);
    (start.elapsed().as_nanos() / 100) as u64
}

/// Returns milliseconds since the last keyboard or mouse input event in the user session.
#[cfg(windows)]
pub fn system_idle_ms() -> u64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

    unsafe {
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut info) != 0 {
            let now = GetTickCount();
            return now.wrapping_sub(info.dwTime) as u64;
        }
    }
    0
}

#[cfg(not(windows))]
pub fn system_idle_ms() -> u64 {
    0
}

/// Spawns a dedicated background thread hosting an invisible top-level Win32 window to reliably receive
/// `WM_POWERBROADCAST` (Sleep/Hibernate/Resume) and `WM_QUERYENDSESSION`/`WM_ENDSESSION` (Shutdown/Logoff).
/// Note: Must be a real top-level window (NOT HWND_MESSAGE) because Windows only broadcasts power/session
/// notifications to top-level windows.
#[cfg(windows)]
pub fn start_power_monitor(callback: Arc<dyn Fn(PowerEvent) + Send + Sync + 'static>) {
    use std::sync::OnceLock;
    use windows_sys::Win32::Foundation::{HANDLE, HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::System::Power::{
        RegisterSuspendResumeNotification, UnregisterSuspendResumeNotification,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW,
        TranslateMessage, DEVICE_NOTIFY_WINDOW_HANDLE, MSG, PBT_APMRESUMEAUTOMATIC,
        PBT_APMRESUMESUSPEND, PBT_APMSUSPEND, WM_ENDSESSION, WM_POWERBROADCAST,
        WM_QUERYENDSESSION, WNDCLASSW, WS_OVERLAPPED,
    };

    static CALLBACK: OnceLock<Arc<dyn Fn(PowerEvent) + Send + Sync + 'static>> = OnceLock::new();
    let _ = CALLBACK.set(callback);

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_POWERBROADCAST => {
                let code = wparam as u32;
                if let Some(cb) = CALLBACK.get() {
                    if code == PBT_APMSUSPEND {
                        cb(PowerEvent::Suspend);
                    } else if code == PBT_APMRESUMEAUTOMATIC || code == PBT_APMRESUMESUSPEND {
                        cb(PowerEvent::Resume);
                    }
                }
                1 // TRUE
            }
            WM_QUERYENDSESSION => {
                if let Some(cb) = CALLBACK.get() {
                    cb(PowerEvent::Shutdown);
                }
                1 // Allow shutdown cleanly after flushing state
            }
            WM_ENDSESSION => {
                if wparam != 0 {
                    if let Some(cb) = CALLBACK.get() {
                        cb(PowerEvent::Shutdown);
                    }
                }
                0
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    std::thread::Builder::new()
        .name("axiom-win32-power".to_string())
        .spawn(move || unsafe {
            let class_name: Vec<u16> = "AxiomPowerMonitorClass\0".encode_utf16().collect();
            let window_name: Vec<u16> = "AxiomPowerMonitor\0".encode_utf16().collect();
            let hinstance = GetModuleHandleW(std::ptr::null());

            let wc = WNDCLASSW {
                style: 0,
                lpfnWndProc: Some(wnd_proc),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: hinstance,
                hIcon: std::ptr::null_mut(),
                hCursor: std::ptr::null_mut(),
                hbrBackground: std::ptr::null_mut(),
                lpszMenuName: std::ptr::null(),
                lpszClassName: class_name.as_ptr(),
            };
            RegisterClassW(&wc);

            let hwnd = CreateWindowExW(
                0,
                class_name.as_ptr(),
                window_name.as_ptr(),
                WS_OVERLAPPED,
                0,
                0,
                0,
                0,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                hinstance,
                std::ptr::null(),
            );

            if hwnd.is_null() {
                return;
            }

            // CRITICAL for Windows 10/11 Modern Standby (S0ix):
            // Without RegisterSuspendResumeNotification, Windows does NOT send PBT_APMSUSPEND
            // when entering Modern Standby!
            let reg_handle = RegisterSuspendResumeNotification(
                hwnd as HANDLE,
                DEVICE_NOTIFY_WINDOW_HANDLE,
            );

            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            if reg_handle != 0 {
                let _ = UnregisterSuspendResumeNotification(reg_handle);
            }
        })
        .ok();
}

#[cfg(not(windows))]
pub fn start_power_monitor(_callback: Arc<dyn Fn(PowerEvent) + Send + Sync + 'static>) {}

/// Applies native Windows 11 rounded corners (DWMWCP_ROUND) and crisp DWM drop shadow
/// to borderless (`decorations: false`) windows so the app feels genuinely native and weighty.
#[cfg(windows)]
pub fn apply_native_window_chrome(hwnd: isize, dark_mode: bool) {
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_ROUND,
    };

    unsafe {
        let hwnd_ptr = hwnd as windows_sys::Win32::Foundation::HWND;
        // Enable native Windows 11 rounded corners (automatically includes native Win11 DWM drop shadow)
        let pref: i32 = DWMWCP_ROUND;
        let _ = DwmSetWindowAttribute(
            hwnd_ptr,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            &pref as *const _ as *const std::ffi::c_void,
            std::mem::size_of::<i32>() as u32,
        );
        // Sync immersive dark frame attribute (subtle window border/shadow tint)
        let dark_val: i32 = if dark_mode { 1 } else { 0 };
        let _ = DwmSetWindowAttribute(
            hwnd_ptr,
            DWMWA_USE_IMMERSIVE_DARK_MODE as u32,
            &dark_val as *const _ as *const std::ffi::c_void,
            std::mem::size_of::<i32>() as u32,
        );
    }
}

#[cfg(not(windows))]
pub fn apply_native_window_chrome(_hwnd: isize, _dark_mode: bool) {}
