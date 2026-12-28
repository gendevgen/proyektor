use crate::models::{RegionRect, WindowRect};

#[cfg(windows)]
pub fn get_source_window_rect(hwnd_val: isize, client_area_only: bool) -> Result<WindowRect, String> {
    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::Graphics::Gdi::ClientToScreen;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClientRect, GetWindowRect, IsIconic, IsWindow, IsWindowVisible,
    };

    let hwnd = HWND(hwnd_val as *mut std::ffi::c_void);
    unsafe {
        if !IsWindow(hwnd).as_bool() {
            return Err("Jendela sumber sudah ditutup.".to_string());
        }
        if !IsWindowVisible(hwnd).as_bool() {
            return Err("Jendela sumber sedang tersembunyi.".to_string());
        }
        if IsIconic(hwnd).as_bool() {
            return Err(
                "Jendela Zoom sedang diminimize! Pulihkan jendela Zoom agar Crop Floating dapat menempel di atasnya."
                    .to_string(),
            );
        }

        if client_area_only {
            let mut client = RECT::default();
            GetClientRect(hwnd, &mut client)
                .map_err(|e| format!("Gagal membaca area dalam jendela sumber: {}", e))?;
            let mut origin = POINT { x: 0, y: 0 };
            let _ = ClientToScreen(hwnd, &mut origin);
            let width = (client.right - client.left).max(16);
            let height = (client.bottom - client.top).max(16);
            Ok(WindowRect {
                x: origin.x,
                y: origin.y,
                width,
                height,
            })
        } else {
            let mut rect = RECT::default();
            GetWindowRect(hwnd, &mut rect)
                .map_err(|e| format!("Gagal membaca posisi jendela sumber: {}", e))?;
            let width = (rect.right - rect.left).max(16);
            let height = (rect.bottom - rect.top).max(16);
            Ok(WindowRect {
                x: rect.left,
                y: rect.top,
                width,
                height,
            })
        }
    }
}

#[cfg(not(windows))]
pub fn get_source_window_rect(
    _hwnd_val: isize,
    _client_area_only: bool,
) -> Result<WindowRect, String> {
    Err("Crop Floating jendela hanya tersedia di Windows.".to_string())
}

/// Returns true ONLY when the user's active foreground window is the selected
/// source window itself, another popup/dialog owned by the same process (e.g.
/// Zoom meeting toolbar/dialog), the viewfinder overlay window, or our compact
/// main floating dock. When the user switches to ANY other app (Firefox, Chrome,
/// Explorer, etc.), this returns false so the overlay hides immediately.
#[cfg(windows)]
pub fn is_source_foreground(
    source_hwnd_val: isize,
    overlay_hwnd_val: isize,
    dock_hwnd_val: isize,
) -> bool {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() {
            return false;
        }
        let fg_val = fg.0 as isize;
        if fg_val == source_hwnd_val
            || fg_val == overlay_hwnd_val
            || (dock_hwnd_val != 0 && fg_val == dock_hwnd_val)
        {
            return true;
        }

        let src = HWND(source_hwnd_val as *mut std::ffi::c_void);
        let mut fg_pid: u32 = 0;
        let mut src_pid: u32 = 0;
        GetWindowThreadProcessId(fg, Some(&mut fg_pid));
        GetWindowThreadProcessId(src, Some(&mut src_pid));

        src_pid != 0 && fg_pid == src_pid
    }
}

#[cfg(not(windows))]
pub fn is_source_foreground(
    _source_hwnd_val: isize,
    _overlay_hwnd_val: isize,
    _dock_hwnd_val: isize,
) -> bool {
    false
}

/// Brings the selected source window (e.g. Zoom) into focus when the operator
/// clicks "Crop Floating" so the overlay appears immediately on top of it.
#[cfg(windows)]
pub fn focus_source_window(source_hwnd_val: isize) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        IsIconic, SetForegroundWindow, ShowWindow, SW_RESTORE,
    };

    let hwnd = HWND(source_hwnd_val as *mut std::ffi::c_void);
    unsafe {
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }
        let _ = SetForegroundWindow(hwnd);
    }
}

#[cfg(not(windows))]
pub fn focus_source_window(_source_hwnd_val: isize) {}

/// Keeps the compact main floating dock strictly above the viewfinder overlay
/// in Win32 Z-order so every button on the dock is always clickable.
#[cfg(windows)]
pub fn ensure_dock_above_overlay(dock_hwnd_val: isize, overlay_hwnd_val: isize) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE,
    };

    if dock_hwnd_val == 0 {
        return;
    }
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER;
    unsafe {
        if overlay_hwnd_val != 0 {
            let ov = HWND(overlay_hwnd_val as *mut std::ffi::c_void);
            let dock = HWND(dock_hwnd_val as *mut std::ffi::c_void);
            // Place overlay directly behind the dock in topmost band
            let _ = SetWindowPos(ov, dock, 0, 0, 0, 0, flags);
        }
        let dock = HWND(dock_hwnd_val as *mut std::ffi::c_void);
        let _ = SetWindowPos(dock, HWND_TOPMOST, 0, 0, 0, 0, flags);
    }
}

#[cfg(not(windows))]
pub fn ensure_dock_above_overlay(_dock_hwnd_val: isize, _overlay_hwnd_val: isize) {}

/// Moves overlay to exact physical virtual-screen coordinates of the source window,
/// keeping it strictly BELOW the compact floating dock in Z-order.
#[cfg(windows)]
pub fn position_overlay_window(
    overlay_hwnd_val: isize,
    dock_hwnd_val: isize,
    rect: &WindowRect,
    show: bool,
) -> Result<(), String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, ShowWindow, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SW_SHOWNOACTIVATE,
    };

    let hwnd = HWND(overlay_hwnd_val as *mut std::ffi::c_void);
    let flags = SWP_NOACTIVATE | SWP_NOOWNERZORDER;
    let insert_after = if dock_hwnd_val != 0 {
        HWND(dock_hwnd_val as *mut std::ffi::c_void)
    } else {
        HWND_TOPMOST
    };

    unsafe {
        SetWindowPos(hwnd, insert_after, rect.x, rect.y, rect.width, rect.height, flags)
            .map_err(|e| format!("Gagal memposisikan viewfinder di atas jendela sumber: {}", e))?;

        if show {
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            // Re-apply bounds once after showing so Windows mixed-DPI scaling snaps cleanly
            let _ = SetWindowPos(hwnd, insert_after, rect.x, rect.y, rect.width, rect.height, flags);
        }
    }

    ensure_dock_above_overlay(dock_hwnd_val, overlay_hwnd_val);
    Ok(())
}

#[cfg(not(windows))]
pub fn position_overlay_window(
    _overlay_hwnd_val: isize,
    _dock_hwnd_val: isize,
    _rect: &WindowRect,
    _show: bool,
) -> Result<(), String> {
    Err("Crop Floating jendela hanya tersedia di Windows.".to_string())
}

#[cfg(windows)]
pub fn set_overlay_visible(overlay_hwnd_val: isize, visible: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE, SW_SHOWNOACTIVATE};

    let hwnd = HWND(overlay_hwnd_val as *mut std::ffi::c_void);
    unsafe {
        let _ = ShowWindow(hwnd, if visible { SW_SHOWNOACTIVATE } else { SW_HIDE });
    }
}

#[cfg(not(windows))]
pub fn set_overlay_visible(_overlay_hwnd_val: isize, _visible: bool) {}

/// Applies a composite window region so that in locked ("Tembus") mode,
/// only the floating mini-toolbar and thin crop border receive mouse input,
/// while clicks inside/outside pass straight through to Zoom underneath.
/// Passing an empty slice clears the region (full interactive drag/resize).
#[cfg(windows)]
pub fn apply_overlay_region(overlay_hwnd_val: isize, rects: &[RegionRect]) -> Result<(), String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{
        CombineRgn, CreateRectRgn, DeleteObject, SetWindowRgn, HRGN, RGN_OR,
    };

    let hwnd = HWND(overlay_hwnd_val as *mut std::ffi::c_void);
    unsafe {
        if rects.is_empty() {
            SetWindowRgn(hwnd, HRGN::default(), true);
            return Ok(());
        }

        let combined = CreateRectRgn(0, 0, 0, 0);
        if combined.is_invalid() {
            return Err("Gagal membuat region overlay Windows.".to_string());
        }

        for r in rects {
            let x1 = r.x;
            let y1 = r.y;
            let x2 = r.x + r.width.max(1);
            let y2 = r.y + r.height.max(1);
            let part = CreateRectRgn(x1, y1, x2, y2);
            if !part.is_invalid() {
                let _ = CombineRgn(combined, combined, part, RGN_OR);
                let _ = DeleteObject(part);
            }
        }

        // System takes ownership of `combined` on success.
        SetWindowRgn(hwnd, combined, true);
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn apply_overlay_region(_overlay_hwnd_val: isize, _rects: &[RegionRect]) -> Result<(), String> {
    Ok(())
}
