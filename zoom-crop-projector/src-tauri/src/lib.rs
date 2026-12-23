mod models;
mod win32_display;
mod win32_dwm;
mod win32_windows;

use models::{MonitorInfo, ProjectionConfig, ScaleMode, WindowInfo, WindowSnapshot};
use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, WindowEvent};
use win32_dwm::DwmProjectorState;

struct AppState {
    dwm: Mutex<DwmProjectorState>,
}

#[derive(Clone, Serialize)]
struct FreezePayload {
    active: bool,
    data_url: Option<String>,
    crop_x: i32,
    crop_y: i32,
    crop_w: i32,
    crop_h: i32,
    scale_mode: String,
    blackout: bool,
}

fn get_hwnd(window: &WebviewWindow) -> Result<isize, String> {
    #[cfg(windows)]
    {
        let raw = window.hwnd().map_err(|e| e.to_string())?.0;
        Ok(raw as isize)
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        Err("HWND hanya tersedia di Windows.".to_string())
    }
}

fn scale_mode_name(mode: &ScaleMode) -> &'static str {
    match mode {
        ScaleMode::Fit => "fit",
        ScaleMode::Fill => "fill",
        ScaleMode::Stretch => "stretch",
    }
}

#[tauri::command]
fn get_monitors() -> Result<Vec<MonitorInfo>, String> {
    win32_display::list_monitors()
}

#[tauri::command]
fn set_display_mode(mode: String) -> Result<String, String> {
    win32_display::trigger_display_mode(&mode)
}

#[tauri::command]
fn get_windows(app: AppHandle) -> Result<Vec<WindowInfo>, String> {
    let mut exclude = Vec::new();
    if let Some(main_win) = app.get_webview_window("main") {
        if let Ok(h) = get_hwnd(&main_win) {
            exclude.push(h);
        }
    }
    if let Some(proj_win) = app.get_webview_window("projector") {
        if let Ok(h) = get_hwnd(&proj_win) {
            exclude.push(h);
        }
    }
    win32_windows::list_windows(&exclude)
}

#[tauri::command]
fn capture_preview(hwnd: isize, client_area_only: bool) -> Result<WindowSnapshot, String> {
    win32_windows::capture_window_snapshot(hwnd, client_area_only)
}

#[tauri::command]
fn start_or_update_projector(
    app: AppHandle,
    state: State<'_, AppState>,
    config: ProjectionConfig,
) -> Result<(), String> {
    let proj_win = app
        .get_webview_window("projector")
        .ok_or_else(|| "Jendela proyektor tidak ditemukan.".to_string())?;

    let monitors = win32_display::list_monitors()?;
    let target_monitor = monitors
        .iter()
        .find(|m| m.id == config.monitor_id)
        .or_else(|| monitors.iter().find(|m| !m.is_primary))
        .or_else(|| monitors.first())
        .ok_or_else(|| "Tidak ada monitor terdeteksi.".to_string())?;

    let proj_hwnd = get_hwnd(&proj_win)?;

    // Position borderless window at exact physical pixel rect of the target monitor
    win32_dwm::move_window_to_monitor(proj_hwnd, target_monitor)?;
    proj_win.show().map_err(|e| e.to_string())?;

    // Optional click-through so operator cursor never interacts with projector window
    win32_dwm::set_click_through(proj_hwnd, config.click_through)?;

    if config.frozen && !config.blackout {
        if let Ok(snap) =
            win32_windows::capture_window_snapshot(config.source_hwnd, config.client_area_only)
        {
            let _ = proj_win.emit(
                "projector-overlay",
                FreezePayload {
                    active: true,
                    data_url: Some(snap.data_url),
                    crop_x: config.crop.x,
                    crop_y: config.crop.y,
                    crop_w: config.crop.width,
                    crop_h: config.crop.height,
                    scale_mode: scale_mode_name(&config.scale_mode).to_string(),
                    blackout: false,
                },
            );
        }
    } else {
        let _ = proj_win.emit(
            "projector-overlay",
            FreezePayload {
                active: false,
                data_url: None,
                crop_x: config.crop.x,
                crop_y: config.crop.y,
                crop_w: config.crop.width,
                crop_h: config.crop.height,
                scale_mode: scale_mode_name(&config.scale_mode).to_string(),
                blackout: config.blackout,
            },
        );
    }

    let show_live_dwm = !config.blackout && !config.frozen;
    let mut dwm_guard = state.dwm.lock().map_err(|e| e.to_string())?;
    win32_dwm::update_thumbnail(
        &mut dwm_guard,
        proj_hwnd,
        config.source_hwnd,
        &config.crop,
        &config.scale_mode,
        config.opacity,
        show_live_dwm,
        config.client_area_only,
    )?;

    Ok(())
}

#[tauri::command]
fn stop_projector(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Ok(mut dwm_guard) = state.dwm.lock() {
        win32_dwm::unregister_thumbnail(&mut dwm_guard);
    }
    if let Some(proj_win) = app.get_webview_window("projector") {
        let _ = proj_win.hide();
    }
    Ok(())
}

#[tauri::command]
fn update_live_crop(
    app: AppHandle,
    state: State<'_, AppState>,
    config: ProjectionConfig,
) -> Result<(), String> {
    let proj_win = app
        .get_webview_window("projector")
        .ok_or_else(|| "Jendela proyektor tidak ditemukan.".to_string())?;
    let proj_hwnd = get_hwnd(&proj_win)?;

    win32_dwm::set_click_through(proj_hwnd, config.click_through)?;

    if config.blackout || !config.frozen {
        let _ = proj_win.emit(
            "projector-overlay",
            FreezePayload {
                active: false,
                data_url: None,
                crop_x: config.crop.x,
                crop_y: config.crop.y,
                crop_w: config.crop.width,
                crop_h: config.crop.height,
                scale_mode: scale_mode_name(&config.scale_mode).to_string(),
                blackout: config.blackout,
            },
        );
    }

    let show_live_dwm = !config.blackout && !config.frozen;
    let mut dwm_guard = state.dwm.lock().map_err(|e| e.to_string())?;
    win32_dwm::update_thumbnail(
        &mut dwm_guard,
        proj_hwnd,
        config.source_hwnd,
        &config.crop,
        &config.scale_mode,
        config.opacity,
        show_live_dwm,
        config.client_area_only,
    )?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState {
            dwm: Mutex::new(DwmProjectorState::default()),
        })
        .invoke_handler(tauri::generate_handler![
            get_monitors,
            set_display_mode,
            get_windows,
            capture_preview,
            start_or_update_projector,
            update_live_crop,
            stop_projector,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { .. } = event {
                    let app = window.app_handle();
                    if let Some(state) = app.try_state::<AppState>() {
                        if let Ok(mut dwm_guard) = state.dwm.lock() {
                            win32_dwm::unregister_thumbnail(&mut dwm_guard);
                        }
                    }
                    if let Some(proj_win) = app.get_webview_window("projector") {
                        let _ = proj_win.close();
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("Gagal menjalankan ZoomCrop Projector");
}
