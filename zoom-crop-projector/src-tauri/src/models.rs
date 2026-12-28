use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
pub struct MonitorInfo {
    pub id: String,
    pub index: usize,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct WindowInfo {
    pub hwnd: isize,
    pub title: String,
    pub width: i32,
    pub height: i32,
    pub is_minimized: bool,
    pub is_zoom: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct WindowSnapshot {
    pub hwnd: isize,
    pub width: i32,
    pub height: i32,
    pub data_url: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
pub struct WindowRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct RegionRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct CropRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ScaleMode {
    Fit,
    Fill,
    Stretch,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ProjectionConfig {
    pub source_hwnd: isize,
    pub monitor_id: String,
    pub crop: CropRect,
    pub scale_mode: ScaleMode,
    pub opacity: u8,
    pub blackout: bool,
    pub frozen: bool,
    pub click_through: bool,
    pub client_area_only: bool,
}
