use crate::models::{CropRect, MonitorInfo, ScaleMode};

#[derive(Default)]
pub struct DwmProjectorState {
    pub thumbnail_id: Option<isize>,
    pub bound_source_hwnd: Option<isize>,
    pub bound_dest_hwnd: Option<isize>,
}

#[cfg(windows)]
pub fn move_window_to_monitor(dest_hwnd_val: isize, monitor: &MonitorInfo) -> Result<(), String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_SHOWWINDOW,
    };

    let hwnd = HWND(dest_hwnd_val as *mut std::ffi::c_void);
    unsafe {
        SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            monitor.x,
            monitor.y,
            monitor.width,
            monitor.height,
            SWP_SHOWWINDOW | SWP_FRAMECHANGED | SWP_NOACTIVATE,
        )
        .map_err(|e| format!("Gagal memindahkan jendela ke proyektor: {}", e))?;
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn move_window_to_monitor(_dest_hwnd_val: isize, _monitor: &MonitorInfo) -> Result<(), String> {
    Err("Fitur ini hanya berjalan di Windows.".to_string())
}

#[cfg(windows)]
pub fn set_click_through(dest_hwnd_val: isize, enabled: bool) -> Result<(), String> {
    use windows::Win32::Foundation::{COLORREF, HWND};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetLayeredWindowAttributes, SetWindowLongPtrW, GWL_EXSTYLE, LWA_ALPHA,
        WS_EX_LAYERED, WS_EX_TRANSPARENT,
    };

    let hwnd = HWND(dest_hwnd_val as *mut std::ffi::c_void);
    unsafe {
        let current = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let layered = WS_EX_LAYERED.0 as isize;
        let transparent = WS_EX_TRANSPARENT.0 as isize;
        let next = if enabled {
            current | layered | transparent
        } else {
            current & !transparent
        };
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
        if enabled {
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
        }
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn set_click_through(_dest_hwnd_val: isize, _enabled: bool) -> Result<(), String> {
    Ok(())
}

#[cfg(windows)]
pub fn update_thumbnail(
    state: &mut DwmProjectorState,
    dest_hwnd_val: isize,
    source_hwnd_val: isize,
    crop: &CropRect,
    scale_mode: &ScaleMode,
    opacity: u8,
    visible: bool,
    client_area_only: bool,
) -> Result<(), String> {
    use windows::Win32::Foundation::{BOOL, HWND, RECT};
    use windows::Win32::Graphics::Dwm::{
        DwmQueryThumbnailSourceSize, DwmRegisterThumbnail, DwmUnregisterThumbnail,
        DwmUpdateThumbnailProperties, DWM_THUMBNAIL_PROPERTIES, DWM_TNP_OPACITY,
        DWM_TNP_RECTDESTINATION, DWM_TNP_RECTSOURCE, DWM_TNP_SOURCECLIENTAREAONLY, DWM_TNP_VISIBLE,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetClientRect, IsIconic, IsWindow};

    let dest_hwnd = HWND(dest_hwnd_val as *mut std::ffi::c_void);
    let src_hwnd = HWND(source_hwnd_val as *mut std::ffi::c_void);

    unsafe {
        if !IsWindow(src_hwnd).as_bool() {
            unregister_thumbnail(state);
            return Err("Jendela sumber sudah ditutup.".to_string());
        }
        if IsIconic(src_hwnd).as_bool() {
            return Err(
                "Jendela Zoom sedang diminimize! Pulihkan jendela Zoom di layar laptop agar tampilan proyektor tetap hidup."
                    .to_string(),
            );
        }

        // Re-register if target or source HWND changed
        let needs_register = state.thumbnail_id.is_none()
            || state.bound_source_hwnd != Some(source_hwnd_val)
            || state.bound_dest_hwnd != Some(dest_hwnd_val);

        if needs_register {
            if let Some(old_id) = state.thumbnail_id.take() {
                let _ = DwmUnregisterThumbnail(old_id);
            }
            let new_id = DwmRegisterThumbnail(dest_hwnd, src_hwnd)
                .map_err(|e| format!("Gagal menghubungkan DWM Thumbnail: {}", e))?;
            state.thumbnail_id = Some(new_id);
            state.bound_source_hwnd = Some(source_hwnd_val);
            state.bound_dest_hwnd = Some(dest_hwnd_val);
        }

        let thumb_id = state
            .thumbnail_id
            .ok_or_else(|| "Handle DWM Thumbnail tidak tersedia.".to_string())?;

        let src_size = DwmQueryThumbnailSourceSize(thumb_id)
            .map_err(|e| format!("Gagal membaca dimensi sumber DWM: {}", e))?;

        let mut dest_rect = RECT::default();
        GetClientRect(dest_hwnd, &mut dest_rect)
            .map_err(|e| format!("Gagal membaca ukuran jendela proyektor: {}", e))?;

        let dst_w = (dest_rect.right - dest_rect.left).max(1) as f64;
        let dst_h = (dest_rect.bottom - dest_rect.top).max(1) as f64;

        let max_src_w = src_size.cx.max(1);
        let max_src_h = src_size.cy.max(1);

        let mut sx1 = crop.x.clamp(0, max_src_w - 1);
        let mut sy1 = crop.y.clamp(0, max_src_h - 1);
        let mut sx2 = (crop.x + crop.width).clamp(sx1 + 1, max_src_w);
        let mut sy2 = (crop.y + crop.height).clamp(sy1 + 1, max_src_h);

        let src_w = (sx2 - sx1).max(1) as f64;
        let src_h = (sy2 - sy1).max(1) as f64;
        let src_aspect = src_w / src_h;
        let dst_aspect = dst_w / dst_h;

        let rc_dest = match scale_mode {
            ScaleMode::Stretch => RECT {
                left: 0,
                top: 0,
                right: dst_w as i32,
                bottom: dst_h as i32,
            },
            ScaleMode::Fit => {
                let (rw, rh) = if src_aspect > dst_aspect {
                    (dst_w, dst_w / src_aspect)
                } else {
                    (dst_h * src_aspect, dst_h)
                };
                let left = ((dst_w - rw) / 2.0).round() as i32;
                let top = ((dst_h - rh) / 2.0).round() as i32;
                RECT {
                    left,
                    top,
                    right: left + rw.round() as i32,
                    bottom: top + rh.round() as i32,
                }
            }
            ScaleMode::Fill => {
                // Trim rcSource symmetrically so output fills projector cleanly with zero distortion
                if src_aspect > dst_aspect {
                    let target_sw = src_h * dst_aspect;
                    let trim_x = ((src_w - target_sw) / 2.0).round() as i32;
                    sx1 = (sx1 + trim_x).clamp(0, max_src_w - 1);
                    sx2 = (sx2 - trim_x).clamp(sx1 + 1, max_src_w);
                } else {
                    let target_sh = src_w / dst_aspect;
                    let trim_y = ((src_h - target_sh) / 2.0).round() as i32;
                    sy1 = (sy1 + trim_y).clamp(0, max_src_h - 1);
                    sy2 = (sy2 - trim_y).clamp(sy1 + 1, max_src_h);
                }
                RECT {
                    left: 0,
                    top: 0,
                    right: dst_w as i32,
                    bottom: dst_h as i32,
                }
            }
        };

        let props = DWM_THUMBNAIL_PROPERTIES {
            dwFlags: DWM_TNP_RECTDESTINATION
                | DWM_TNP_RECTSOURCE
                | DWM_TNP_OPACITY
                | DWM_TNP_VISIBLE
                | DWM_TNP_SOURCECLIENTAREAONLY,
            rcDestination: rc_dest,
            rcSource: RECT {
                left: sx1,
                top: sy1,
                right: sx2,
                bottom: sy2,
            },
            opacity,
            fVisible: BOOL::from(visible),
            fSourceClientAreaOnly: BOOL::from(client_area_only),
        };

        DwmUpdateThumbnailProperties(thumb_id, &props)
            .map_err(|e| format!("Gagal memperbarui properti DWM Thumbnail: {}", e))?;
    }

    Ok(())
}

#[cfg(not(windows))]
pub fn update_thumbnail(
    _state: &mut DwmProjectorState,
    _dest_hwnd_val: isize,
    _source_hwnd_val: isize,
    _crop: &CropRect,
    _scale_mode: &ScaleMode,
    _opacity: u8,
    _visible: bool,
    _client_area_only: bool,
) -> Result<(), String> {
    Err("DWM Thumbnail hanya tersedia di Windows.".to_string())
}

#[cfg(windows)]
pub fn unregister_thumbnail(state: &mut DwmProjectorState) {
    use windows::Win32::Graphics::Dwm::DwmUnregisterThumbnail;

    if let Some(id) = state.thumbnail_id.take() {
        unsafe {
            let _ = DwmUnregisterThumbnail(id);
        }
    }
    state.bound_source_hwnd = None;
    state.bound_dest_hwnd = None;
}

#[cfg(not(windows))]
pub fn unregister_thumbnail(state: &mut DwmProjectorState) {
    state.thumbnail_id = None;
    state.bound_source_hwnd = None;
    state.bound_dest_hwnd = None;
}
