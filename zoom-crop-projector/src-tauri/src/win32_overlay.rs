use crate::models::{RegionRect, WindowRect};

#[cfg(windows)]
pub fn get_source_window_rect(hwnd_val: isize, client_area_only: bool) -> Result<WindowRect, String> {
    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::Graphics::Gdi::ClientToScreen;
    use windows::Win32::UI::WindowsAndMessaging::{GetClientRect, GetWindowRect, IsIconic, IsWindow};

    let hwnd = HWND(hwnd_val as *mut std::ffi::c_void);
    unsafe {
        if !IsWindow(hwnd).as_bool() {
            return Err("Jendela sumber sudah ditutup.".to_string());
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

#[cfg(windows)]
pub fn position_overlay_window(overlay_hwnd_val: isize, rect: &WindowRect) -> Result<(), String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW,
    };

    let hwnd = HWND(overlay_hwnd_val as *mut std::ffi::c_void);
    unsafe {
        SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            rect.x,
            rect.y,
            rect.width,
            rect.height,
            SWP_SHOWWINDOW | SWP_NOACTIVATE,
        )
        .map_err(|e| format!("Gagal menempelkan Crop Floating di atas jendela sumber: {}", e))?;
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn position_overlay_window(
    _overlay_hwnd_val: isize,
    _rect: &WindowRect,
) -> Result<(), String> {
    Err("Crop Floating jendela hanya tersedia di Windows.".to_string())
}

/// Applies a composite window region so that in locked ("Tembus Zoom") mode,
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
                CombineRgn(combined, combined, part, RGN_OR);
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
