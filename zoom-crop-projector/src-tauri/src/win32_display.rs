use crate::models::MonitorInfo;

#[cfg(windows)]
pub fn list_monitors() -> Result<Vec<MonitorInfo>, String> {
    use windows::Win32::Foundation::{BOOL, LPARAM, RECT};
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW,
    };

    const MONITORINFOF_PRIMARY_FLAG: u32 = 1;

    unsafe extern "system" fn enum_proc(
        hmonitor: HMONITOR,
        _hdc: HDC,
        _lprect: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        let monitors = &mut *(lparam.0 as *mut Vec<MonitorInfo>);
        let mut info = MONITORINFOEXW {
            monitorInfo: MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFOEXW>() as u32,
                ..Default::default()
            },
            szDevice: [0; 32],
        };

        if GetMonitorInfoW(hmonitor, &mut info as *mut MONITORINFOEXW as *mut MONITORINFO)
            .as_bool()
        {
            let rect = info.monitorInfo.rcMonitor;
            let len = info
                .szDevice
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(info.szDevice.len());
            let device = String::from_utf16_lossy(&info.szDevice[..len]);
            let is_primary = (info.monitorInfo.dwFlags & MONITORINFOF_PRIMARY_FLAG) != 0;
            let index = monitors.len() + 1;
            let label = if is_primary {
                format!("Layar {} (Utama)", index)
            } else {
                format!("Layar {} (Eksternal / Proyektor)", index)
            };

            monitors.push(MonitorInfo {
                id: device,
                index,
                name: label,
                x: rect.left,
                y: rect.top,
                width: rect.right - rect.left,
                height: rect.bottom - rect.top,
                is_primary,
            });
        }

        BOOL(1)
    }

    let mut monitors: Vec<MonitorInfo> = Vec::new();
    let ok = unsafe {
        EnumDisplayMonitors(
            None,
            None,
            Some(enum_proc),
            LPARAM(&mut monitors as *mut Vec<MonitorInfo> as isize),
        )
    };

    if !ok.as_bool() {
        return Err("Gagal membaca daftar monitor Windows.".to_string());
    }

    monitors.sort_by_key(|m| (if m.is_primary { 0 } else { 1 }, m.x, m.y));
    for (i, m) in monitors.iter_mut().enumerate() {
        m.index = i + 1;
        m.name = if m.is_primary {
            format!("Layar {} (Utama)", i + 1)
        } else {
            format!("Layar {} (Proyektor / Extend)", i + 1)
        };
    }

    Ok(monitors)
}

#[cfg(not(windows))]
pub fn list_monitors() -> Result<Vec<MonitorInfo>, String> {
    Err("Fitur ini hanya berjalan di Windows.".to_string())
}

#[cfg(windows)]
pub fn trigger_display_mode(mode: &str) -> Result<String, String> {
    use std::process::Command;

    let arg = match mode {
        "extend" => "/extend",
        "clone" => "/clone",
        "internal" => "/internal",
        "external" => "/external",
        _ => return Err("Mode layar tidak dikenali.".to_string()),
    };

    Command::new("DisplaySwitch.exe")
        .arg(arg)
        .spawn()
        .map_err(|e| format!("Gagal menjalankan DisplaySwitch.exe {}: {}", arg, e))?;

    Ok(format!("Mode layar diubah ke {}", mode.to_uppercase()))
}

#[cfg(not(windows))]
pub fn trigger_display_mode(_mode: &str) -> Result<String, String> {
    Err("DisplaySwitch (Win+P) hanya tersedia di Windows.".to_string())
}
