import { CropRect, MonitorInfo, ScaleMode, SourceWindow } from "../types/projector";

export const SAMPLE_ZOOM_IMAGE = "/assets/aistudio/gambar_2988ed4a.png";

export const DEFAULT_SAMPLE_WINDOW: SourceWindow = {
  id: "sample-zoom-oikumene",
  title: "Gereja Oikumene's Zoom Meeting",
  width: 1280,
  height: 720,
  isMinimized: false,
  isZoom: true,
  kind: "sample",
  previewUrl: SAMPLE_ZOOM_IMAGE,
};

export const MIN_CROP_SIZE = 16;

export function clampCrop(
  crop: CropRect,
  sourceWidth: number,
  sourceHeight: number
): CropRect {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return crop;
  }
  const width = Math.max(MIN_CROP_SIZE, Math.min(crop.width, sourceWidth));
  const height = Math.max(MIN_CROP_SIZE, Math.min(crop.height, sourceHeight));
  const x = Math.max(0, Math.min(crop.x, sourceWidth - width));
  const y = Math.max(0, Math.min(crop.y, sourceHeight - height));
  return { x, y, width, height };
}

/**
 * Computes smart trim crop that removes the top title bar, bottom toolbar,
 * and side window border of a Zoom Workplace window — mirroring app.js.
 */
export function computeZoomBarTrim(
  sourceWidth: number,
  sourceHeight: number,
  clientAreaOnly: boolean
): CropRect {
  // Scale trim offsets proportionally against a standard 1280x720 baseline
  // while matching the exact original offsets at 720p.
  const scaleY = sourceHeight / 720;
  const scaleX = sourceWidth / 1280;
  const trimTop = Math.round((clientAreaOnly ? 44 : 52) * Math.max(scaleY, 0.75));
  const trimBottom = Math.round((clientAreaOnly ? 74 : 84) * Math.max(scaleY, 0.75));
  const trimSide = Math.round((clientAreaOnly ? 6 : 12) * Math.max(scaleX, 0.75));

  return clampCrop(
    {
      x: trimSide,
      y: trimTop,
      width: Math.max(64, sourceWidth - trimSide * 2),
      height: Math.max(64, sourceHeight - trimTop - trimBottom),
    },
    sourceWidth,
    sourceHeight
  );
}

/**
 * Computes source & destination rectangles for Fit / Fill / Stretch rendering,
 * mirroring win32_dwm.rs and projector.html.
 */
export function computeBlitRects(
  crop: CropRect,
  imgWidth: number,
  imgHeight: number,
  viewWidth: number,
  viewHeight: number,
  scaleMode: ScaleMode
): {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
} {
  let sx = Math.max(0, Math.min(crop.x, Math.max(0, imgWidth - 1)));
  let sy = Math.max(0, Math.min(crop.y, Math.max(0, imgHeight - 1)));
  let sw = Math.max(1, Math.min(crop.width, imgWidth - sx));
  let sh = Math.max(1, Math.min(crop.height, imgHeight - sy));

  const srcAspect = sw / sh;
  const dstAspect = viewWidth / Math.max(1, viewHeight);

  let dx = 0;
  let dy = 0;
  let dw = viewWidth;
  let dh = viewHeight;

  if (scaleMode === "fit") {
    if (srcAspect > dstAspect) {
      dw = viewWidth;
      dh = viewWidth / srcAspect;
      dy = (viewHeight - dh) / 2;
    } else {
      dh = viewHeight;
      dw = viewHeight * srcAspect;
      dx = (viewWidth - dw) / 2;
    }
  } else if (scaleMode === "fill") {
    if (srcAspect > dstAspect) {
      const targetSw = sh * dstAspect;
      sx += (sw - targetSw) / 2;
      sw = targetSw;
    } else {
      const targetSh = sw / dstAspect;
      sy += (sh - targetSh) / 2;
      sh = targetSh;
    }
  }

  return { sx, sy, sw, sh, dx, dy, dw, dh };
}

interface ScreenDetailLike {
  label?: string;
  left: number;
  top: number;
  width: number;
  height: number;
  isPrimary: boolean;
}

interface WindowWithScreenDetails extends Window {
  getScreenDetails?: () => Promise<{ screens: ScreenDetailLike[] }>;
}

export async function detectMonitors(allowPrompt = false): Promise<{
  monitors: MonitorInfo[];
  usedNativeMultiScreen: boolean;
}> {
  const win = window as WindowWithScreenDetails;

  if (allowPrompt && typeof win.getScreenDetails === "function") {
    try {
      const details = await win.getScreenDetails();
      if (details.screens.length > 0) {
        const sorted = [...details.screens].sort((a, b) => {
          if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
          if (a.left !== b.left) return a.left - b.left;
          return a.top - b.top;
        });

        const monitors: MonitorInfo[] = sorted.map((s, idx) => ({
          id: `screen-${idx}-${s.left}x${s.top}`,
          index: idx + 1,
          name: s.isPrimary
            ? `Layar ${idx + 1} (Utama)`
            : s.label
              ? `Layar ${idx + 1} (${s.label})`
              : `Layar ${idx + 1} (Proyektor / Extend)`,
          x: s.left,
          y: s.top,
          width: s.width,
          height: s.height,
          isPrimary: s.isPrimary,
        }));

        return { monitors, usedNativeMultiScreen: true };
      }
    } catch {
      // Permission declined or unsupported inside iframe; fall through to standard detection
    }
  }

  const w = window.screen.width || 1920;
  const h = window.screen.height || 1080;
  const isExtended = Boolean(
    (window.screen as Screen & { isExtended?: boolean }).isExtended
  );

  const monitors: MonitorInfo[] = [
    {
      id: "primary-display",
      index: 1,
      name: "Layar 1 (Utama)",
      x: 0,
      y: 0,
      width: w,
      height: h,
      isPrimary: true,
    },
  ];

  if (isExtended || allowPrompt) {
    monitors.push({
      id: "projector-extend",
      index: 2,
      name: "Layar 2 (Proyektor / Extend)",
      x: w,
      y: 0,
      width: 1920,
      height: 1080,
      isPrimary: false,
    });
  }

  return { monitors, usedNativeMultiScreen: false };
}

export const BROADCAST_CHANNEL_NAME = "gendev_crop_proyektor_channel_v1";
