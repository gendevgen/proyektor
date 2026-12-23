use crate::models::{WindowInfo, WindowSnapshot};

#[cfg(windows)]
pub fn list_windows(exclude_hwnds: &[isize]) -> Result<Vec<WindowInfo>, String> {
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowRect, GetWindowTextLengthW, GetWindowTextW, IsIconic, IsWindowVisible,
    };

    struct EnumCtx {
        windows: Vec<WindowInfo>,
        exclude: Vec<isize>,
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let ctx = &mut *(lparam.0 as *mut EnumCtx);
        let raw = hwnd.0 as isize;

        if ctx.exclude.contains(&raw) || !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }

        let title_len = GetWindowTextLengthW(hwnd);
        if title_len <= 0 {
            return BOOL(1);
        }

        let mut buf = vec![0u16; (title_len + 1) as usize];
        let copied = GetWindowTextW(hwnd, &mut buf);
        if copied <= 0 {
            return BOOL(1);
        }

        let title = String::from_utf16_lossy(&buf[..copied as usize]).trim().to_string();
        if title.is_empty()
            || title == "Program Manager"
            || title == "Settings"
            || title == "Microsoft Text Input Application"
            || title == "Windows Input Experience"
        {
            return BOOL(1);
        }

        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return BOOL(1);
        }

        let width = (rect.right - rect.left).max(0);
        let height = (rect.bottom - rect.top).max(0);
        let is_minimized = IsIconic(hwnd).as_bool();

        if !is_minimized && (width < 120 || height < 80) {
            return BOOL(1);
        }

        let lower = title.to_lowercase();
        let is_zoom = lower.contains("zoom");

        ctx.windows.push(WindowInfo {
            hwnd: raw,
            title,
            width,
            height,
            is_minimized,
            is_zoom,
        });

        BOOL(1)
    }

    let mut ctx = EnumCtx {
        windows: Vec::new(),
        exclude: exclude_hwnds.to_vec(),
    };

    unsafe {
        EnumWindows(Some(enum_proc), LPARAM(&mut ctx as *mut EnumCtx as isize))
            .map_err(|e| format!("Gagal memindai jendela Windows: {}", e))?;
    }

    // Prioritize Zoom windows at the top, then alphabetical
    ctx.windows.sort_by(|a, b| {
        b.is_zoom
            .cmp(&a.is_zoom)
            .then_with(|| a.is_minimized.cmp(&b.is_minimized))
            .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
    });

    Ok(ctx.windows)
}

#[cfg(not(windows))]
pub fn list_windows(_exclude_hwnds: &[isize]) -> Result<Vec<WindowInfo>, String> {
    Err("Fitur ini hanya berjalan di Windows.".to_string())
}

#[cfg(windows)]
pub fn capture_window_snapshot(hwnd_val: isize, client_area_only: bool) -> Result<WindowSnapshot, String> {
    use base64::engine::general_purpose::STANDARD as BASE64;
    use base64::Engine;
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits,
        GetWindowDC, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        SRCCOPY,
    };
    use windows::Win32::Storage::Xps::{PrintWindow, PRINT_WINDOW_FLAGS};
    use windows::Win32::UI::WindowsAndMessaging::{GetClientRect, GetWindowRect, IsIconic, IsWindow};

    let hwnd = HWND(hwnd_val as *mut std::ffi::c_void);

    unsafe {
        if !IsWindow(hwnd).as_bool() {
            return Err("Jendela sumber sudah ditutup.".to_string());
        }
        if IsIconic(hwnd).as_bool() {
            return Err(
                "Jendela sumber sedang diminimize. Buka kembali jendela Zoom (boleh tertutup aplikasi lain di belakang).".to_string(),
            );
        }

        let mut rect = RECT::default();
        if client_area_only {
            GetClientRect(hwnd, &mut rect)
                .map_err(|e| format!("Gagal membaca ukuran area jendela: {}", e))?;
        } else {
            GetWindowRect(hwnd, &mut rect)
                .map_err(|e| format!("Gagal membaca ukuran jendela: {}", e))?;
        }

        let width = (rect.right - rect.left).max(1);
        let height = (rect.bottom - rect.top).max(1);

        let src_dc = GetWindowDC(hwnd);
        if src_dc.0.is_null() {
            return Err("Gagal mengakses Device Context jendela sumber.".to_string());
        }

        let mem_dc = CreateCompatibleDC(src_dc);
        let hbm = CreateCompatibleBitmap(src_dc, width, height);
        let old_obj = SelectObject(mem_dc, hbm);

        // PW_RENDERFULLCONTENT (2) captures Chromium/DirectComposition windows like Zoom.
        // PW_CLIENTONLY (1) limits capture to the client area when requested.
        let mut flags = 2u32; // PW_RENDERFULLCONTENT
        if client_area_only {
            flags |= 1u32; // PW_CLIENTONLY
        }
        let printed = PrintWindow(hwnd, mem_dc, PRINT_WINDOW_FLAGS(flags)).as_bool();
        if !printed {
            let _ = BitBlt(mem_dc, 0, 0, width, height, src_dc, 0, 0, SRCCOPY);
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height, // Top-down bitmap so rows match screen Y directly
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                biSizeImage: (width as u32) * (height as u32) * 4,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [Default::default()],
        };

        let pixel_bytes_len = (width as usize) * (height as usize) * 4;
        let mut pixels = vec![0u8; pixel_bytes_len];

        let copied_lines = GetDIBits(
            mem_dc,
            hbm,
            0,
            height as u32,
            Some(pixels.as_mut_ptr() as *mut std::ffi::c_void),
            &mut bmi,
            DIB_RGB_COLORS,
        );

        SelectObject(mem_dc, old_obj);
        let _ = DeleteObject(hbm);
        let _ = DeleteDC(mem_dc);
        let _ = ReleaseDC(hwnd, src_dc);

        if copied_lines == 0 {
            return Err("Gagal mengambil piksel preview dari jendela sumber.".to_string());
        }

        // Build uncompressed 32-bit BMP (54-byte header + pixel data)
        let file_size = 54u32 + (pixel_bytes_len as u32);
        let mut bmp = Vec::with_capacity(file_size as usize);
        bmp.extend_from_slice(b"BM");
        bmp.extend_from_slice(&file_size.to_le_bytes());
        bmp.extend_from_slice(&0u16.to_le_bytes());
        bmp.extend_from_slice(&0u16.to_le_bytes());
        bmp.extend_from_slice(&54u32.to_le_bytes()); // Pixel offset

        bmp.extend_from_slice(&40u32.to_le_bytes()); // biSize
        bmp.extend_from_slice(&width.to_le_bytes());
        bmp.extend_from_slice(&(-height).to_le_bytes());
        bmp.extend_from_slice(&1u16.to_le_bytes()); // biPlanes
        bmp.extend_from_slice(&32u16.to_le_bytes()); // biBitCount
        bmp.extend_from_slice(&0u32.to_le_bytes()); // BI_RGB
        bmp.extend_from_slice(&(pixel_bytes_len as u32).to_le_bytes());
        bmp.extend_from_slice(&0i32.to_le_bytes());
        bmp.extend_from_slice(&0i32.to_le_bytes());
        bmp.extend_from_slice(&0u32.to_le_bytes());
        bmp.extend_from_slice(&0u32.to_le_bytes());
        bmp.extend_from_slice(&pixels);

        let data_url = format!("data:image/bmp;base64,{}", BASE64.encode(&bmp));

        Ok(WindowSnapshot {
            hwnd: hwnd_val,
            width,
            height,
            data_url,
        })
    }
}

#[cfg(not(windows))]
pub fn capture_window_snapshot(
    _hwnd_val: isize,
    _client_area_only: bool,
) -> Result<WindowSnapshot, String> {
    Err("Fitur ini hanya berjalan di Windows.".to_string())
}
