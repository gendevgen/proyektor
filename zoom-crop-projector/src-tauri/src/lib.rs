mod models;
mod win32_display;
mod win32_dwm;
mod win32_overlay;
mod win32_windows;

use models::{
    CropRect, MonitorInfo, ProjectionConfig, RegionRect, ScaleMode, WindowInfo, WindowRect,
};
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::Duration;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State, WebviewWindow, WindowEvent,
};
use win32_dwm::DwmProjectorState;

struct AppState {
    dwm: Mutex<DwmProjectorState>,
    overlay_running: Arc<AtomicBool>,
    overlay_generation: Arc<AtomicU64>,
    projector_watchdog_running: Arc<AtomicBool>,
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
struct ProjectorStatusPayload {
    disconnected: bool,
    click_through: bool,
}

#[derive(Clone, Serialize)]
struct OverlaySyncPayload {
    source_width: i32,
    source_height: i32,
    crop: CropRect,
    locked: bool,
    aspect: String,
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

fn check_projector_disconnected(target_monitor_id: &str) -> bool {
    match win32_display::list_monitors() {
        Ok(monitors) => {
            let has_external = monitors.iter().any(|m| !m.is_primary);
            let target_exists = monitors.iter().any(|m| m.id == target_monitor_id);
            !has_external || !target_exists
        }
        Err(_) => true,
    }
}

fn stop_overlay_internal(app: &AppHandle, state: &AppState) {
    let stop_gen = state.overlay_generation.fetch_add(1, Ordering::SeqCst) + 1;
    state.overlay_running.store(false, Ordering::SeqCst);

    if let Some(overlay_win) = app.get_webview_window("crop_overlay") {
        if let Ok(hwnd) = get_hwnd(&overlay_win) {
            win32_overlay::set_overlay_visible(hwnd, false);
        }

        let app_clone = app.clone();
        let gen_ref = state.overlay_generation.clone();
        let ov_clone = overlay_win.clone();
        let _ = app.run_on_main_thread(move || {
            if gen_ref.load(Ordering::SeqCst) != stop_gen {
                return;
            }
            if let Ok(hwnd) = get_hwnd(&ov_clone) {
                let _ = win32_overlay::apply_overlay_region(hwnd, &[]);
                win32_overlay::set_overlay_visible(hwnd, false);
            }
            let _ = ov_clone.hide();
            let _ = app_clone.emit("overlay-closed", ());
        });
    }

    let _ = app.emit("overlay-closed", ());
}

fn stop_projector_internal(app: &AppHandle, state: &AppState) {
    state.projector_watchdog_running.store(false, Ordering::SeqCst);
    if let Ok(mut dwm_guard) = state.dwm.lock() {
        win32_dwm::unregister_thumbnail(&mut dwm_guard);
    }
    if let Some(proj_win) = app.get_webview_window("projector") {
        let _ = proj_win.hide();
    }
    if let Ok(mut live) = state.projector_live.lock() {
        *live = false;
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
    for label in ["main", "projector", "crop_overlay"] {
        if let Some(w) = app.get_webview_window(label) {
            if let Ok(h) = get_hwnd(&w) {
                exclude.push(h);
            }
        }
    }
    win32_windows::list_windows(&exclude)
}

fn raise_dock_above_overlay(app: &AppHandle) {
    let dock_hwnd = app
        .get_webview_window("main")
        .and_then(|w| get_hwnd(&w).ok())
        .unwrap_or(0);
    let ov_hwnd = app
        .get_webview_window("crop_overlay")
        .and_then(|w| get_hwnd(&w).ok())
        .unwrap_or(0);
    win32_overlay::ensure_dock_above_overlay(dock_hwnd, ov_hwnd);
}

#[tauri::command]
fn resize_main_dock(app: AppHandle, width: f64, height: f64) -> Result<(), String> {
    let main_win = app
        .get_webview_window("main")
        .ok_or_else(|| "Jendela floating tidak ditemukan.".to_string())?;
    let res = main_win
        .set_size(LogicalSize::new(width.max(180.0), height.max(48.0)))
        .map_err(|e| e.to_string());
    raise_dock_above_overlay(&app);
    res
}

#[tauri::command]
fn position_dock_top_center(app: AppHandle, width: f64) -> Result<(), String> {
    let main_win = app
        .get_webview_window("main")
        .ok_or_else(|| "Jendela floating tidak ditemukan.".to_string())?;
    if let Ok(monitors) = win32_display::list_monitors() {
        if let Some(primary) = monitors
            .iter()
            .find(|m| m.is_primary)
            .or_else(|| monitors.first())
        {
            let scale = main_win.scale_factor().unwrap_or(1.0);
            let dock_w_px = (width * scale).round() as i32;
            let x = primary.x + ((primary.width - dock_w_px) / 2).max(0);
            let y = primary.y + (12.0 * scale).round() as i32;
            let _ = main_win.set_position(PhysicalPosition::new(x, y));
        }
    }
    raise_dock_above_overlay(&app);
    Ok(())
}

#[tauri::command]
fn start_drag_dock(app: AppHandle) -> Result<(), String> {
    let main_win = app
        .get_webview_window("main")
        .ok_or_else(|| "Jendela floating tidak ditemukan.".to_string())?;
    raise_dock_above_overlay(&app);
    main_win.start_dragging().map_err(|e| e.to_string())
}

#[tauri::command]
fn exit_app(app: AppHandle, state: State<'_, AppState>) {
    state.overlay_generation.fetch_add(1, Ordering::SeqCst);
    state.overlay_running.store(false, Ordering::SeqCst);
    state.projector_watchdog_running.store(false, Ordering::SeqCst);
    if let Ok(mut dwm_guard) = state.dwm.lock() {
        win32_dwm::unregister_thumbnail(&mut dwm_guard);
    }
    if let Some(ov_win) = app.get_webview_window("crop_overlay") {
        if let Ok(hwnd) = get_hwnd(&ov_win) {
            win32_overlay::set_overlay_visible(hwnd, false);
        }
        let _ = ov_win.close();
    }
    if let Some(proj_win) = app.get_webview_window("projector") {
        let _ = proj_win.close();
    }
    app.exit(0);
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

    let disconnected = !monitors.iter().any(|m| !m.is_primary)
        || !monitors.iter().any(|m| m.id == config.monitor_id);

    // If projector is missing, force click-through OFF so user can always close the output window
    let effective_click_through = config.click_through && !disconnected;

    win32_dwm::move_window_to_monitor(proj_hwnd, target_monitor)?;
    proj_win.show().map_err(|e| e.to_string())?;
    win32_dwm::set_click_through(proj_hwnd, effective_click_through)?;

    let _ = proj_win.emit(
        "projector-status",
        ProjectorStatusPayload {
            disconnected,
            click_through: effective_click_through,
        },
    );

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

    // Monitor watchdog thread: detects sudden HDMI/projector loss and immediately unlocks the Close button
    let was_watching = state.projector_watchdog_running.swap(true, Ordering::SeqCst);
    if !was_watching {
        let watching = state.projector_watchdog_running.clone();
        let app_handle = app.clone();
        let initial_disconnected = disconnected;

        std::thread::spawn(move || {
            let mut last_disconnected = initial_disconnected;
            while watching.load(Ordering::SeqCst) {
                std::thread::sleep(Duration::from_millis(1000));
                if !watching.load(Ordering::SeqCst) {
                    break;
                }

                let (monitor_id, user_click_through) = app_handle
                    .try_state::<AppState>()
                    .and_then(|s| {
                        s.overlay_config
                            .lock()
                            .ok()
                            .and_then(|c| c.as_ref().map(|x| (x.monitor_id.clone(), x.click_through)))
                    })
                    .unwrap_or_else(|| (String::new(), true));

                let now_disconnected = check_projector_disconnected(&monitor_id);
                if now_disconnected != last_disconnected {
                    last_disconnected = now_disconnected;
                    let eff_ct = user_click_through && !now_disconnected;
                    if let Some(pw) = app_handle.get_webview_window("projector") {
                        if let Ok(ph) = get_hwnd(&pw) {
                            let _ = win32_dwm::set_click_through(ph, eff_ct);
                        }
                        let _ = pw.emit(
                            "projector-status",
                            ProjectorStatusPayload {
                                disconnected: now_disconnected,
                                click_through: eff_ct,
                            },
                        );
                    }
                    let _ = app_handle.emit_to("main", "projector-disconnected", now_disconnected);
                }
            }
        });
    }

    Ok(())
}

#[tauri::command]
fn stop_projector(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    stop_projector_internal(&app, &state);
    Ok(())
}

#[tauri::command]
fn close_projector_from_output(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    stop_projector_internal(&app, &state);
    let _ = app.emit_to("main", "projector-closed-from-output", ());
    Ok(())
}

#[tauri::command]
fn update_live_crop(
    app: AppHandle,
    state: State<'_, AppState>,
    config: ProjectionConfig,
) -> Result<(), String> {
    if let Ok(mut cfg) = state.overlay_config.lock() {
        *cfg = Some(config.clone());
    }

    let projector_live = state.projector_live.lock().map(|l| *l).unwrap_or(false);
    if !projector_live {
        return Ok(());
    }

    let proj_win = app
        .get_webview_window("projector")
        .ok_or_else(|| "Jendela proyektor tidak ditemukan.".to_string())?;
    let proj_hwnd = get_hwnd(&proj_win)?;

    let disconnected = check_projector_disconnected(&config.monitor_id);
    let effective_click_through = config.click_through && !disconnected;
    win32_dwm::set_click_through(proj_hwnd, effective_click_through)?;

    let _ = proj_win.emit(
        "projector-status",
        ProjectorStatusPayload {
            disconnected,
            click_through: effective_click_through,
        },
    );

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

#[tauri::command]
fn sync_overlay_view(
    app: AppHandle,
    state: State<'_, AppState>,
    crop: CropRect,
    locked: bool,
    aspect: String,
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

    if let Some(cfg) = maybe_cfg {
        if let Ok(rect) = win32_overlay::get_source_window_rect(cfg.source_hwnd, cfg.client_area_only) {
            let _ = app.emit_to(
                "crop_overlay",
                "overlay-sync",
                OverlaySyncPayload {
                    source_width: rect.width,
                    source_height: rect.height,
                    crop,
                    locked,
                    aspect,
                },
            );
        }
    }

    raise_dock_above_overlay(&app);
    Ok(())
}

#[tauri::command]
fn show_floating_crop(
    app: AppHandle,
    state: State<'_, AppState>,
    config: ProjectionConfig,
    focus_source: bool,
    locked: bool,
    aspect: String,
) -> Result<WindowRect, String> {
    let overlay_win = app
        .get_webview_window("crop_overlay")
        .ok_or_else(|| "Jendela viewfinder tidak ditemukan.".to_string())?;

    let rect = win32_overlay::get_source_window_rect(config.source_hwnd, config.client_area_only)?;
    let overlay_hwnd = get_hwnd(&overlay_win)?;
    let dock_hwnd = app
        .get_webview_window("main")
        .and_then(|w| get_hwnd(&w).ok())
        .unwrap_or(0);

    if focus_source {
        win32_overlay::focus_source_window(config.source_hwnd);
    }

    let initial_show =
        focus_source || win32_overlay::is_source_foreground(config.source_hwnd, overlay_hwnd, dock_hwnd);

    win32_overlay::position_overlay_window(overlay_hwnd, dock_hwnd, &rect, initial_show)?;

    if let Ok(mut cfg) = state.overlay_config.lock() {
        *cfg = Some(config.clone());
    }

    let my_gen = state.overlay_generation.fetch_add(1, Ordering::SeqCst) + 1;
    state.overlay_running.store(true, Ordering::SeqCst);

    let _ = overlay_win.emit(
        "overlay-sync",
        OverlaySyncPayload {
            source_width: rect.width,
            source_height: rect.height,
            crop: config.crop.clone(),
            locked,
            aspect,
        },
    );

    let running = state.overlay_running.clone();
    let gen = state.overlay_generation.clone();
    let app_handle = app.clone();
    let source_hwnd = config.source_hwnd;
    let client_area_only = config.client_area_only;

    std::thread::spawn(move || {
        let mut last_rect: Option<WindowRect> = Some(rect);
        let mut last_visible = initial_show;
        let mut last_hwnd = source_hwnd;

        while running.load(Ordering::SeqCst) && gen.load(Ordering::SeqCst) == my_gen {
            std::thread::sleep(Duration::from_millis(120));
            if !running.load(Ordering::SeqCst) || gen.load(Ordering::SeqCst) != my_gen {
                break;
            }

            let (tracked_hwnd, tracked_client_only) = app_handle
                .try_state::<AppState>()
                .and_then(|s| {
                    s.overlay_config
                        .lock()
                        .ok()
                        .and_then(|c| c.as_ref().map(|x| (x.source_hwnd, x.client_area_only)))
                })
                .unwrap_or((source_hwnd, client_area_only));

            let Some(ov) = app_handle.get_webview_window("crop_overlay") else {
                continue;
            };
            let Ok(ov_hwnd) = get_hwnd(&ov) else {
                continue;
            };
            let cur_dock_hwnd = app_handle
                .get_webview_window("main")
                .and_then(|w| get_hwnd(&w).ok())
                .unwrap_or(0);

            if tracked_hwnd != last_hwnd {
                last_hwnd = tracked_hwnd;
                last_rect = None;
            }

            let is_active =
                win32_overlay::is_source_foreground(tracked_hwnd, ov_hwnd, cur_dock_hwnd);
            let rect_result =
                win32_overlay::get_source_window_rect(tracked_hwnd, tracked_client_only);

            if !running.load(Ordering::SeqCst) || gen.load(Ordering::SeqCst) != my_gen {
                break;
            }

            match (is_active, rect_result) {
                (true, Ok(next_rect)) => {
                    let moved = last_rect != Some(next_rect);
                    if !last_visible || moved {
                        if !running.load(Ordering::SeqCst) || gen.load(Ordering::SeqCst) != my_gen {
                            break;
                        }
                        let _ = win32_overlay::position_overlay_window(
                            ov_hwnd,
                            cur_dock_hwnd,
                            &next_rect,
                            !last_visible,
                        );
                        if moved {
                            let _ = ov.emit("overlay-source-resized", next_rect);
                        }
                        if !last_visible {
                            let _ = ov.emit("overlay-visibility-restored", next_rect);
                        }
                        last_rect = Some(next_rect);
                        last_visible = true;
                    } else {
                        // Keep dock pinned strictly above overlay
                        win32_overlay::ensure_dock_above_overlay(cur_dock_hwnd, ov_hwnd);
                    }
                }
                _ => {
                    if last_visible {
                        win32_overlay::set_overlay_visible(ov_hwnd, false);
                        last_visible = false;
                    }
                }
            }
        }
    });

    Ok(rect)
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
        .ok_or_else(|| "Jendela viewfinder tidak ditemukan.".to_string())?;
    let overlay_hwnd = get_hwnd(&overlay_win)?;
    let res = win32_overlay::apply_overlay_region(overlay_hwnd, &rects);
    raise_dock_above_overlay(&app);
    res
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState {
            dwm: Mutex::new(DwmProjectorState::default()),
            overlay_running: Arc::new(AtomicBool::new(false)),
            overlay_generation: Arc::new(AtomicU64::new(0)),
            projector_watchdog_running: Arc::new(AtomicBool::new(false)),
            overlay_config: Mutex::new(None),
            projector_live: Mutex::new(false),
        })
        .invoke_handler(tauri::generate_handler![
            get_monitors,
            set_display_mode,
            get_windows,
            resize_main_dock,
            position_dock_top_center,
            start_drag_dock,
            exit_app,
            start_or_update_projector,
            update_live_crop,
            stop_projector,
            close_projector_from_output,
            sync_overlay_view,
            show_floating_crop,
            hide_floating_crop,
            set_overlay_passthrough,
            update_crop_from_overlay,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { .. } = event {
                    let app = window.app_handle();
                    if let Some(state) = app.try_state::<AppState>() {
                        state.overlay_generation.fetch_add(1, Ordering::SeqCst);
                        state.overlay_running.store(false, Ordering::SeqCst);
                        state.projector_watchdog_running.store(false, Ordering::SeqCst);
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
