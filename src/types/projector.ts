export interface MonitorInfo {
  id: string;
  index: number;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isPrimary: boolean;
}

export type WindowSourceKind = "sample" | "capture" | "image";

export interface SourceWindow {
  id: string;
  title: string;
  width: number;
  height: number;
  isMinimized: boolean;
  isZoom: boolean;
  kind: WindowSourceKind;
  previewUrl?: string;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ScaleMode = "fit" | "fill" | "stretch";

export interface CropPreset {
  name: string;
  scaleMode: ScaleMode;
  crop: CropRect;
}

export interface ProjectionStateMessage {
  type: "sync";
  active: boolean;
  sourceUrl: string | null;
  sourceWidth: number;
  sourceHeight: number;
  crop: CropRect;
  scaleMode: ScaleMode;
  opacity: number;
  blackout: boolean;
  frozen: boolean;
  clickThrough: boolean;
  monitorName: string;
  monitorWidth: number;
  monitorHeight: number;
  disconnected?: boolean;
}
