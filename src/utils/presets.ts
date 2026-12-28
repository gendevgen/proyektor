import { CropPreset } from "../types/projector";

const PRESETS_KEY = "gendev_crop_presets_v1";
const LEGACY_PRESETS_KEY = "zoomcrop_presets_v1";

export function loadPresets(): CropPreset[] {
  try {
    const raw =
      localStorage.getItem(PRESETS_KEY) ??
      localStorage.getItem(LEGACY_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

export function savePresets(list: CropPreset[]): void {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(list));
  } catch {
    // Ignore quota errors in restricted storage environments
  }
}
