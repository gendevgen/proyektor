mod models;
mod win32_display;
mod win32_dwm;
mod win32_overlay;
mod win32_windows;

use models::{
    CropRect, MonitorInfo, ProjectionConfig, RegionRect, ScaleMode, WindowInfo, WindowRect,
    WindowSnapshot,
};
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, WindowEvent};
use win32_dwm::DwmProjectorState;

struct AppState {
    dwm: Mutex<DwmProjectorState>,
    overlay_running: Arc<AtomicBool>,
    overlay_config: Mutex<Option<ProjectionConfig>>,
    projector_live: Mutex<bool>,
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

#[derive(Clone, Serialize)]
struct OverlaySyncPayload {
    source_width: i32,
    source_height: i32,
    crop: CropRect,
    projector_live: bool,
    blackout: bool,
    frozen: bool,
    client_area_only: bool,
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

fn stop_overlay_internal(app: &AppHandle, state: &AppState) {
    state.overlay_running.store(false, Ordering::SeqCst);
    if let Some(overlay_win) = app.get_webview_window("crop_overlay") {
        if let Ok(hwnd) = get_hwnd(&overlay_win) {
            let _ = win32_overlay::apply_overlay_region(hwnd, &[]);
        }
        let _ = overlay_win.hide();
    }
    let _ = app.emit_to("main", "overlay-closed", ());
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
    for label in ["main", "projector", "crop_overlay"] {
        if let Some(w) = app.get_webview_window(label) {
            if let Ok(h) = get_hwnd(&w) {
                exclude.push(h);
            }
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

    win32_dwm::move_window_to_monitor(proj_hwnd, target_monitor)?;
    proj_win.show().map_err(|e| e.to_string())?;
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

    if let Ok(mut live) = state.projector_live.lock() {
        *live = true;
    }
    if let Ok(mut cfg) = state.overlay_config.lock() {
        *cfg = Some(config.clone());
    }

    // Keep floating crop overlay status buttons synced
    if state.overlay_running.load(Ordering::SeqCst) {
        if let Ok(rect) = win32_overlay::get_source_window_rect(config.source_hwnd, config.client_area_only) {
            let _ = app.emit_to(
                "crop_overlay",
                "overlay-sync",
                OverlaySyncPayload {
                    source_width: rect.width,
                    source_height: rect.height,
                    crop: config.crop.clone(),
                    projector_live: true,
                    blackout: config.blackout,
                    frozen: config.frozen,
                    client_area_only: config.client_area_only,
                },
            );
        }
    }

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
    if let Ok(mut live) = state.projector_live.lock() {
        *live = false;
    }
    if state.overlay_running.load(Ordering::SeqCst) {
        if let Ok(cfg_guard) = state.overlay_config.lock() {
            if let Some(cfg) = cfg_guard.as_ref() {
                if let Ok(rect) = win32_overlay::get_source_window_rect(cfg.source_hwnd, cfg.client_area_only) {
                    let _ = app.emit_to(
                        "crop_overlay",
                        "overlay-sync",
                        OverlaySyncPayload {
                            source_width: rect.width,
                            source_height: rect.height,
                            crop: cfg.crop.clone(),
                            projector_live: false,
                            blackout: false,
                            frozen: false,
                            client_area_only: cfg.client_area_only,
                        },
                    );
                }
            }
        }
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

    if let Ok(mut cfg) = state.overlay_config.lock() {
        *cfg = Some(config.clone());
    }

    Ok(())
}

#[tauri::command]
fn show_floating_crop(
    app: AppHandle,
    state: State<'_, AppState>,
    config: ProjectionConfig,
) -> Result<(), String> {
    let overlay_win = app
        .get_webview_window("crop_overlay")
        .ok_or_else(|| "Jendela Crop Floating tidak ditemukan.".to_string())?;

    let rect = win32_overlay::get_source_window_rect(config.source_hwnd, config.client_area_only)?;
    let overlay_hwnd = get_hwnd(&overlay_win)?;

    // Ensure full interactive region when opening
    win32_overlay::apply_overlay_region(overlay_hwnd, &[])?;
    win32_overlay::position_overlay_window(overlay_hwnd, &rect)?;
    overlay_win.show().map_err(|e| e.to_string())?;

    let projector_live = state.projector_live.lock().map(|l| *l).unwrap_or(false);
    if let Ok(mut cfg) = state.overlay_config.lock() {
        *cfg = Some(config.clone());
    }

    let _ = overlay_win.emit(
        "overlay-sync",
        OverlaySyncPayload {
            source_width: rect.width,
            source_height: rect.height,
            crop: config.crop.clone(),
            projector_live,
            blackout: config.blackout,
            frozen: config.frozen,
            client_area_only: config.client_area_only,
        },
    );

    // Spawn lightweight follower thread so the floating crop stays glued if Zoom moves/resizes
    let was_running = state.overlay_running.swap(true, Ordering::SeqCst);
    if !was_running {
        let running = state.overlay_running.clone();
        let app_handle = app.clone();
        let source_hwnd = config.source_hwnd;
        let client_area_only = config.client_area_only;

        std::thread::spawn(move || {
            let mut last_rect: Option<WindowRect> = Some(rect);
            while running.load(Ordering::SeqCst) {
                std::thread::sleep(Duration::from_millis(220));
                if !running.load(Ordering::SeqCst) {
                    break;
                }

                let (tracked_hwnd, tracked_client_only) = app_handle
                    .try_state::<AppState>()
                    .and_then(|s| s.overlay_config.lock().ok().and_then(|c| c.as_ref().map(|x| (x.source_hwnd, x.client_area_only))))
                    .unwrap_or((source_hwnd, client_area_only));

                match win32_overlay::get_source_window_rect(tracked_hwnd, tracked_client_only) {
                    Ok(next_rect) => {
                        if last_rect != Some(next_rect) {
                            if let Some(ov) = app_handle.get_webview_window("crop_overlay") {
                                if let Ok(ov_hwnd) = get_hwnd(&ov) {
                                    let _ = win32_overlay::position_overlay_window(ov_hwnd, &next_rect);
                                    let _ = ov.emit("overlay-source-resized", next_rect);
                                }
                            }
                            last_rect = Some(next_rect);
                        }
                    }
                    Err(_) => {
                        // Source minimized or closed — temporarily hide overlay without destroying state
                        if let Some(ov) = app_handle.get_webview_window("crop_overlay") {
                            let _ = ov.hide();
                        }
                    }
                }
            }
        });
    }

    Ok(())
}

#[tauri::command]
fn hide_floating_crop(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    stop_overlay_internal(&app, &state);
    Ok(())
}

#[tauri::command]
fn set_overlay_passthrough(app: AppHandle, rects: Vec<RegionRect>) -> Result<(), String> {
    let overlay_win = app
        .get_webview_window("crop_overlay")
        .ok_or_else(|| "Jendela Crop Floating tidak ditemukan.".to_string())?;
    let overlay_hwnd = get_hwnd(&overlay_win)?;
    win32_overlay::apply_overlay_region(overlay_hwnd, &rects)
}

#[tauri::command]
fn update_crop_from_overlay(
    app: AppHandle,
    state: State<'_, AppState>,
    crop: CropRect,
) -> Result<(), String> {
    let maybe_cfg = {
        let mut cfg_guard = state.overlay_config.lock().map_err(|e| e.to_string())?;
        if let Some(cfg) = cfg_guard.as_mut() {
            cfg.crop = crop.clone();
            Some(cfg.clone())
        } else {
            None
        }
    };

    let projector_live = state.projector_live.lock().map(|l| *l).unwrap_or(false);
    if projector_live {
        if let Some(cfg) = maybe_cfg {
            if let Some(proj_win) = app.get_webview_window("projector") {
                if let Ok(proj_hwnd) = get_hwnd(&proj_win) {
                    let show_live_dwm = !cfg.blackout && !cfg.frozen;
                    if let Ok(mut dwm_guard) = state.dwm.lock() {
                        let _ = win32_dwm::update_thumbnail(
                            &mut dwm_guard,
                            proj_hwnd,
                            cfg.source_hwnd,
                            &cfg.crop,
                            &cfg.scale_mode,
                            cfg.opacity,
                            show_live_dwm,
                            cfg.client_area_only,
                        );
                    }
                }
            }
        }
    }

    let _ = app.emit_to("main", "crop-changed-from-overlay", crop);
    Ok(())
}

#[tauri::command]
fn overlay_quick_action(app: AppHandle, state: State<'_, AppState>, action: String) -> Result<(), String> {
    if action == "close_overlay" {
        stop_overlay_internal(&app, &state);
        return Ok(());
    }
    let _ = app.emit_to("main", "overlay-action", action);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState {
            dwm: Mutex::new(DwmProjectorState::default()),
            overlay_running: Arc::new(AtomicBool::new(false)),
            overlay_config: Mutex::new(None),
            projector_live: Mutex::new(false),
        })
        .invoke_handler(tauri::generate_handler![
            get_monitors,
            set_display_mode,
            get_windows,
            capture_preview,
            start_or_update_projector,
            update_live_crop,
            stop_projector,
            show_floating_crop,
            hide_floating_crop,
            set_overlay_passthrough,
            update_crop_from_overlay,
            overlay_quick_action,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { .. } = event {
                    let app = window.app_handle();
                    if let Some(state) = app.try_state::<AppState>() {
                        state.overlay_running.store(false, Ordering::SeqCst);
                        if let Ok(mut dwm_guard) = state.dwm.lock() {
                            win32_dwm::unregister_thumbnail(&mut dwm_guard);
                        }
                    }
                    if let Some(proj_win) = app.get_webview_window("projector") {
                        let _ = proj_win.close();
                    }
                    if let Some(ov_win) = app.get_webview_window("crop_overlay") {
                        let _ = ov_win.close();
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("Gagal menjalankan gendev Crop Proyektor");
}
