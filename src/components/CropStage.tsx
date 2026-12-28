import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Lock,
  Unlock,
  Scissors,
  Snowflake,
  EyeOff,
  Tv,
  X,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  GripVertical,
  Bookmark,
  Monitor,
  AppWindow,
  RefreshCw,
  Upload,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import {
  CropPreset,
  CropRect,
  MonitorInfo,
  ScaleMode,
  SourceWindow,
} from "../types/projector";
import {
  AspectPreset,
  MIN_CROP_SIZE,
  applyAspectRatio,
  clampCrop,
  formatAspectRatio,
} from "../utils/projector";

interface FloatingCropStageProps {
  windows: SourceWindow[];
  selectedWindowId: string;
  onSelectWindow: (id: string) => void;
  onCaptureScreen: () => void;
  onUploadImage: (file: File) => void;
  isLiveCaptureActive: boolean;
  monitors: MonitorInfo[];
  selectedMonitorId: string;
  onSelectMonitor: (id: string) => void;
  onRefreshMonitors: () => void;
  onActivateExtend: () => void;
  onOpenProjectorTab: () => void;
  projectorDisconnected: boolean;
  previewUrl: string | null;
  liveStream: MediaStream | null;
  sourceTitle: string;
  sourceWidth: number;
  sourceHeight: number;
  crop: CropRect;
  scaleMode: ScaleMode;
  opacityPct: number;
  clickThrough: boolean;
  clientAreaOnly: boolean;
  dockVisible: boolean;
  projectorLive: boolean;
  frozen: boolean;
  blackout: boolean;
  onChangeCrop: (next: CropRect) => void;
  onChangeScaleMode: (mode: ScaleMode) => void;
  onChangeOpacityPct: (val: number) => void;
  onToggleClickThrough: (val: boolean) => void;
  onToggleClientArea: (val: boolean) => void;
  onZoomPreset: () => void;
  onCloseDock: () => void;
  onToggleProjector: () => void;
  onToggleFreeze: () => void;
  onToggleBlackout: () => void;
  onMediaDimensions: (w: number, h: number) => void;
  presets: CropPreset[];
  onSavePreset: (name: string) => boolean;
  onLoadPreset: (preset: CropPreset) => void;
  onDeletePreset: (index: number) => void;
  toast: { message: string; isError: boolean } | null;
}

type HandleDir = "move" | "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
type DrawerTab = "none" | "source" | "monitor" | "ratio" | "presets";

const HANDLES: { dir: Exclude<HandleDir, "move">; className: string }[] = [
  { dir: "nw", className: "-left-1.5 -top-1.5 cursor-nwse-resize" },
  { dir: "ne", className: "-right-1.5 -top-1.5 cursor-nesw-resize" },
  { dir: "sw", className: "-left-1.5 -bottom-1.5 cursor-nesw-resize" },
  { dir: "se", className: "-right-1.5 -bottom-1.5 cursor-nwse-resize" },
  { dir: "n", className: "left-1/2 -top-1.5 -ml-1.5 cursor-ns-resize" },
  { dir: "s", className: "left-1/2 -bottom-1.5 -ml-1.5 cursor-ns-resize" },
  { dir: "w", className: "-left-1.5 top-1/2 -mt-1.5 cursor-ew-resize" },
  { dir: "e", className: "-right-1.5 top-1/2 -mt-1.5 cursor-ew-resize" },
];

const ASPECT_OPTIONS: { value: AspectPreset; label: string }[] = [
  { value: "free", label: "Bebas" },
  { value: "16:9", label: "16:9" },
  { value: "4:3", label: "4:3" },
  { value: "1:1", label: "1:1" },
];

const SCALE_OPTIONS: { value: ScaleMode; label: string }[] = [
  { value: "fit", label: "Fit" },
  { value: "fill", label: "Fill" },
  { value: "stretch", label: "Stretch" },
];

export const FloatingCropStage: React.FC<FloatingCropStageProps> = ({
  windows,
  selectedWindowId,
  onSelectWindow,
  onCaptureScreen,
  onUploadImage,
  isLiveCaptureActive,
  monitors,
  selectedMonitorId,
  onSelectMonitor,
  onRefreshMonitors,
  onActivateExtend,
  onOpenProjectorTab,
  projectorDisconnected,
  previewUrl,
  liveStream,
  sourceTitle,
  sourceWidth,
  sourceHeight,
  crop,
  scaleMode,
  opacityPct,
  clickThrough,
  clientAreaOnly,
  dockVisible,
  projectorLive,
  frozen,
  blackout,
  onChangeCrop,
  onChangeScaleMode,
  onChangeOpacityPct,
  onToggleClickThrough,
  onToggleClientArea,
  onZoomPreset,
  onCloseDock,
  onToggleProjector,
  onToggleFreeze,
  onToggleBlackout,
  onMediaDimensions,
  presets,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  toast,
}) => {
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const frameWrapRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dispSize, setDispSize] = useState({ width: 0, height: 0 });
  const [overlayLocked, setOverlayLocked] = useState(false);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<DrawerTab>("none");
  const [floatingPresetName, setFloatingPresetName] = useState("");
  const [aspectPreset, setAspectPreset] = useState<AspectPreset>("free");
  const [isDragging, setIsDragging] = useState(false);
  const [toolbarPos, setToolbarPos] = useState<{ x: number; y: number } | null>(
    null
  );

  const dragRef = useRef<{
    dir: HandleDir;
    startX: number;
    startY: number;
    origCrop: CropRect;
  } | null>(null);
  const tbDragRef = useRef<{ offsetX: number; offsetY: number } | null>(null);

  const hasSource = Boolean(liveStream || previewUrl);

  const toggleDrawer = (tab: DrawerTab) => {
    setActiveDrawer((curr) => (curr === tab ? "none" : tab));
    setToolbarCollapsed(false);
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (liveStream) {
      video.srcObject = liveStream;
      video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [liveStream]);

  const recomputeDisplaySize = useCallback(() => {
    const wrap = stageWrapRef.current;
    if (!wrap || !sourceWidth || !sourceHeight) return;
    const rect = wrap.getBoundingClientRect();
    const availW = Math.max(240, rect.width - 24);
    const availH = Math.max(180, rect.height - 24);
    const scale = Math.min(availW / sourceWidth, availH / sourceHeight);
    setDispSize({
      width: Math.round(sourceWidth * scale),
      height: Math.round(sourceHeight * scale),
    });
  }, [sourceWidth, sourceHeight]);

  useEffect(() => {
    recomputeDisplaySize();
    window.addEventListener("resize", recomputeDisplaySize);
    const observer = new ResizeObserver(recomputeDisplaySize);
    if (stageWrapRef.current) observer.observe(stageWrapRef.current);
    return () => {
      window.removeEventListener("resize", recomputeDisplaySize);
      observer.disconnect();
    };
  }, [recomputeDisplaySize]);

  // Escape closes active drawer first, then stops projector, otherwise closes floating dock
  useEffect(() => {
    if (!dockVisible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (activeDrawer !== "none") {
          setActiveDrawer("none");
        } else if (projectorLive) {
          onToggleProjector();
        } else {
          onCloseDock();
        }
        return;
      }
      if (overlayLocked || !sourceWidth || !sourceHeight) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT") return;
      const step = e.shiftKey ? 10 : 1;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onChangeCrop(clampCrop({ ...crop, x: crop.x - step }, sourceWidth, sourceHeight));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onChangeCrop(clampCrop({ ...crop, x: crop.x + step }, sourceWidth, sourceHeight));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        onChangeCrop(clampCrop({ ...crop, y: crop.y - step }, sourceWidth, sourceHeight));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        onChangeCrop(clampCrop({ ...crop, y: crop.y + step }, sourceWidth, sourceHeight));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    dockVisible,
    activeDrawer,
    projectorLive,
    overlayLocked,
    crop,
    sourceWidth,
    sourceHeight,
    onChangeCrop,
    onToggleProjector,
    onCloseDock,
  ]);

  const sx = sourceWidth > 0 ? dispSize.width / sourceWidth : 0;
  const sy = sourceHeight > 0 ? dispSize.height / sourceHeight : 0;

  const boxLeft = Math.round(crop.x * sx);
  const boxTop = Math.round(crop.y * sy);
  const boxWidth = Math.max(1, Math.round(crop.width * sx));
  const boxHeight = Math.max(1, Math.round(crop.height * sy));

  const wRound = Math.round(crop.width);
  const hRound = Math.round(crop.height);
  const ratioLabel = formatAspectRatio(wRound, hRound);

  const handleSelectAspect = (preset: AspectPreset) => {
    setAspectPreset(preset);
    if (preset !== "free") {
      onChangeCrop(applyAspectRatio(crop, preset, sourceWidth, sourceHeight));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sourceWidth || !sourceHeight || overlayLocked) return;
    const target = e.target as HTMLElement;
    const dir = (target.dataset?.dir as HandleDir) || "move";
    dragRef.current = {
      dir,
      startX: e.clientX,
      startY: e.clientY,
      origCrop: { ...crop },
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || dispSize.width <= 0 || dispSize.height <= 0) return;

    const dx = ((e.clientX - drag.startX) / dispSize.width) * sourceWidth;
    const dy = ((e.clientY - drag.startY) / dispSize.height) * sourceHeight;
    const o = drag.origCrop;
    let { x, y, width, height } = o;

    if (drag.dir === "move") {
      x = o.x + dx;
      y = o.y + dy;
    } else {
      if (drag.dir.includes("e")) width = o.width + dx;
      if (drag.dir.includes("s")) height = o.height + dy;
      if (drag.dir.includes("w")) {
        const maxX = o.x + o.width - MIN_CROP_SIZE;
        x = Math.min(maxX, Math.max(0, o.x + dx));
        width = o.x + o.width - x;
      }
      if (drag.dir.includes("n")) {
        const maxY = o.y + o.height - MIN_CROP_SIZE;
        y = Math.min(maxY, Math.max(0, o.y + dy));
        height = o.y + o.height - y;
      }

      if (aspectPreset !== "free") {
        const targetRatio =
          aspectPreset === "16:9" ? 16 / 9 : aspectPreset === "4:3" ? 4 / 3 : 1;
        if (drag.dir === "n" || drag.dir === "s") {
          width = height * targetRatio;
        } else {
          height = width / targetRatio;
        }
      }
    }

    onChangeCrop(clampCrop({ x, y, width, height }, sourceWidth, sourceHeight));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsDragging(false);
  };

  const handleToolbarDragStart = (e: React.PointerEvent<HTMLButtonElement>) => {
    const tb = toolbarRef.current;
    const wrap = stageWrapRef.current;
    if (!tb || !wrap) return;
    const tbRect = tb.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    tbDragRef.current = {
      offsetX: e.clientX - tbRect.left,
      offsetY: e.clientY - tbRect.top,
    };
    setToolbarPos({
      x: tbRect.left - wrapRect.left,
      y: tbRect.top - wrapRect.top,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const handleToolbarDragMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = tbDragRef.current;
    const tb = toolbarRef.current;
    const wrap = stageWrapRef.current;
    if (!d || !tb || !wrap) return;
    const wrapRect = wrap.getBoundingClientRect();
    const maxLeft = Math.max(8, wrapRect.width - tb.offsetWidth - 8);
    const maxTop = Math.max(8, wrapRect.height - tb.offsetHeight - 8);
    const x = Math.max(8, Math.min(maxLeft, e.clientX - wrapRect.left - d.offsetX));
    const y = Math.max(8, Math.min(maxTop, e.clientY - wrapRect.top - d.offsetY));
    setToolbarPos({ x, y });
  };

  const handleToolbarDragEnd = () => {
    tbDragRef.current = null;
  };

  const mediaClipStyle = clientAreaOnly
    ? { clipPath: "inset(2% 0.5% 0% 0.5%)" }
    : undefined;

  const accentHex = overlayLocked ? "#22c55e" : "#ff3b30";

  return (
    <div
      ref={stageWrapRef}
      className="w-full h-full stage-dot-grid flex items-center justify-center overflow-hidden p-3 relative select-none"
    >
      {/* Hidden file picker for uploading local screenshot */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadImage(f);
          e.target.value = "";
        }}
      />

      {/* Primary Floating Dock — THE main app UI */}
      {dockVisible && (
        <div
          ref={toolbarRef}
          style={
            toolbarPos
              ? { left: toolbarPos.x, top: toolbarPos.y }
              : { left: "50%", top: 14, transform: "translateX(-50%)" }
          }
          className="fixed z-40 flex flex-col items-stretch rounded-[12px] bg-[#0f131a]/92 backdrop-blur-md border border-white/15 shadow-[0_18px_46px_rgba(0,0,0,0.72)] overflow-hidden max-w-[calc(100vw-24px)]"
        >
          <div className="flex items-center gap-1 px-2.5 py-1.5 whitespace-nowrap overflow-x-auto">
            <button
              type="button"
              onPointerDown={handleToolbarDragStart}
              onPointerMove={handleToolbarDragMove}
              onPointerUp={handleToolbarDragEnd}
              onPointerCancel={handleToolbarDragEnd}
              title="Geser posisi dock floating"
              className="inline-flex items-center gap-1.5 pr-2 mr-0.5 border-r border-white/12 text-[11.5px] font-bold text-[#f1f5f9] cursor-grab active:cursor-grabbing shrink-0"
            >
              <GripVertical className="w-3.5 h-3.5 text-muted" />
              {projectorLive && (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    blackout
                      ? "bg-danger"
                      : frozen
                        ? "bg-warn"
                        : "bg-[#22c55e]"
                  }`}
                />
              )}
              <span>gendev Crop</span>
            </button>

            {!toolbarCollapsed && (
              <>
                <button
                  type="button"
                  onClick={() => toggleDrawer("source")}
                  title="Pilih sumber jendela / tangkap layar / gambar"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    activeDrawer === "source"
                      ? "bg-primary/25 text-[#93c5fd] border border-primary/40"
                      : "bg-white/8 hover:bg-white/14 text-text"
                  }`}
                >
                  <AppWindow className="w-3 h-3" />
                  <span className="max-w-[96px] truncate">
                    {activeDrawer === "source" ? "Sumber" : sourceTitle}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleDrawer("monitor")}
                  title="Pilih layar proyektor & Win+P Extend"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    activeDrawer === "monitor"
                      ? "bg-primary/25 text-[#93c5fd] border border-primary/40"
                      : projectorDisconnected
                        ? "bg-warn/20 text-[#fcd34d] hover:bg-warn/30"
                        : "bg-white/8 hover:bg-white/14 text-text"
                  }`}
                >
                  <Monitor className="w-3 h-3" />
                  <span>Layar</span>
                </button>

                <div className="w-px h-4 bg-white/12 mx-0.5 shrink-0" />

                <button
                  type="button"
                  onClick={() => setOverlayLocked((v) => !v)}
                  title={
                    overlayLocked
                      ? "Buka kunci untuk geser/ubah ukuran kotak crop"
                      : "Kunci bingkai agar klik tembus ke aplikasi sumber"
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    overlayLocked
                      ? "bg-accent text-white"
                      : "bg-white/8 hover:bg-white/14 text-text"
                  }`}
                >
                  {overlayLocked ? (
                    <Lock className="w-3 h-3" />
                  ) : (
                    <Unlock className="w-3 h-3" />
                  )}
                  <span>{overlayLocked ? "Tembus" : "Atur"}</span>
                </button>

                <button
                  type="button"
                  onClick={onZoomPreset}
                  title="Potong bar atas & bawah Zoom"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[7px] bg-white/8 hover:bg-white/14 text-text text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Trim</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleDrawer("ratio")}
                  title="Rasio aspek & mode skala"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    activeDrawer === "ratio"
                      ? "bg-primary/25 text-[#93c5fd] border border-primary/40"
                      : "bg-white/8 hover:bg-white/14 text-text"
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{aspectPreset === "free" ? "Rasio" : aspectPreset}</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleDrawer("presets")}
                  title="Simpan atau muat preset crop"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    activeDrawer === "presets"
                      ? "bg-accent/30 text-[#5eead4] border border-accent/50"
                      : "bg-white/8 hover:bg-white/14 text-text"
                  }`}
                >
                  <Bookmark className="w-3 h-3" />
                  <span>Preset</span>
                </button>

                <div className="w-px h-4 bg-white/12 mx-0.5 shrink-0" />

                <button
                  type="button"
                  onClick={onToggleFreeze}
                  title="Bekukan frame (Ctrl + F)"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    frozen
                      ? "bg-warn text-white"
                      : "bg-white/8 hover:bg-white/14 text-text"
                  }`}
                >
                  <Snowflake className="w-3 h-3" />
                  <span>Beku</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleBlackout}
                  title="Layar hitam (Ctrl + B)"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    blackout
                      ? "bg-danger text-white"
                      : "bg-white/8 hover:bg-white/14 text-text"
                  }`}
                >
                  <EyeOff className="w-3 h-3" />
                  <span>Hitam</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleProjector}
                  title="Tampilkan / Hentikan Proyektor (Ctrl + P)"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    projectorLive
                      ? "bg-live text-white"
                      : "bg-primary hover:bg-primary-hover text-white"
                  }`}
                >
                  <Tv className="w-3 h-3" />
                  <span>{projectorLive ? "Live" : "Tayang"}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setToolbarCollapsed((v) => !v);
                setActiveDrawer("none");
              }}
              title={toolbarCollapsed ? "Perluas dock" : "Ciutkan dock"}
              className="inline-flex items-center justify-center w-6 h-6 rounded-[6px] text-muted hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              {toolbarCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onCloseDock();
              }}
              title="Sembunyikan Floating (Esc / Ctrl + G)"
              className="inline-flex items-center justify-center w-7 h-6 ml-0.5 rounded-[6px] text-[#cbd5e1] hover:text-white hover:bg-danger/85 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Drawer: Sumber */}
          {!toolbarCollapsed && activeDrawer === "source" && (
            <div className="px-3 py-2.5 border-t border-white/10 bg-black/30 flex flex-col gap-2 text-[11.5px]">
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedWindowId}
                  onChange={(e) => onSelectWindow(e.target.value)}
                  className="flex-1 min-w-[200px] bg-input-bg text-text border border-white/15 rounded-[6px] px-2 py-1 text-[11.5px] outline-none focus:border-primary"
                >
                  {windows.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.isZoom ? "★ " : ""}
                      {w.title} ({w.width}×{w.height})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onCaptureScreen}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-primary hover:bg-primary-hover text-white font-semibold cursor-pointer whitespace-nowrap"
                >
                  <AppWindow className="w-3 h-3" />
                  <span>{isLiveCaptureActive ? "Ganti Live" : "Tangkap Layar"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-white/10 hover:bg-white/16 text-text font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3 h-3" />
                  <span>Gambar</span>
                </button>
              </div>
              <label className="inline-flex items-center gap-2 text-muted text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={clientAreaOnly}
                  onChange={(e) => onToggleClientArea(e.target.checked)}
                  className="projector-check"
                />
                <span>Hanya area dalam jendela (abaikan bingkai OS)</span>
              </label>
            </div>
          )}

          {/* Drawer: Layar / Proyektor */}
          {!toolbarCollapsed && activeDrawer === "monitor" && (
            <div className="px-3 py-2.5 border-t border-white/10 bg-black/30 flex flex-col gap-2 text-[11.5px]">
              {projectorDisconnected && (
                <div className="flex items-center gap-1.5 text-[#fcd34d] text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Hanya 1 layar terdeteksi. Hubungkan proyektor lalu klik Aktifkan Extend.
                  </span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedMonitorId}
                  onChange={(e) => onSelectMonitor(e.target.value)}
                  className="flex-1 min-w-[180px] bg-input-bg text-text border border-white/15 rounded-[6px] px-2 py-1 text-[11.5px] outline-none focus:border-primary"
                >
                  {monitors.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — {m.width}×{m.height}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onRefreshMonitors}
                  title="Segarkan daftar layar"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-[6px] bg-white/10 hover:bg-white/16 text-text cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onActivateExtend}
                  className="px-2.5 py-1 rounded-[6px] bg-accent hover:bg-accent-hover text-white font-semibold cursor-pointer whitespace-nowrap"
                >
                  Extend (Win+P)
                </button>
                <button
                  type="button"
                  onClick={onOpenProjectorTab}
                  title="Salin tautan output proyektor (#projector)"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-white/10 hover:bg-white/16 text-text font-semibold cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Tab Output</span>
                </button>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-muted">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <span>Opasitas</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={opacityPct}
                    onChange={(e) => onChangeOpacityPct(Number(e.target.value))}
                    className="w-24 projector-range"
                  />
                  <span className="tabular-nums w-8 text-text">{opacityPct}%</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clickThrough}
                    onChange={(e) => onToggleClickThrough(e.target.checked)}
                    className="projector-check"
                  />
                  <span>Tembus klik proyektor</span>
                </label>
              </div>
            </div>
          )}

          {/* Drawer: Rasio & Skala */}
          {!toolbarCollapsed && activeDrawer === "ratio" && (
            <div className="px-3 py-2 border-t border-white/10 bg-black/30 flex items-center gap-2.5 text-[11px] whitespace-nowrap">
              <span className="text-muted">Rasio</span>
              <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-[6px]">
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelectAspect(opt.value)}
                    className={`px-2 py-0.5 rounded-[4px] font-semibold transition-colors cursor-pointer ${
                      aspectPreset === opt.value
                        ? "bg-primary text-white"
                        : "text-muted hover:text-text"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="w-px h-3.5 bg-white/12" />
              <span className="text-muted">Skala</span>
              <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-[6px]">
                {SCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeScaleMode(opt.value)}
                    className={`px-2 py-0.5 rounded-[4px] font-semibold transition-colors cursor-pointer ${
                      scaleMode === opt.value
                        ? "bg-accent text-white"
                        : "text-muted hover:text-text"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="ml-auto text-muted tabular-nums">
                {wRound} × {hRound} · {ratioLabel}
              </span>
            </div>
          )}

          {/* Drawer: Preset */}
          {!toolbarCollapsed && activeDrawer === "presets" && (
            <div className="px-3 py-2 border-t border-white/10 bg-black/30 flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={floatingPresetName}
                  onChange={(e) => setFloatingPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      if (onSavePreset(floatingPresetName)) {
                        setFloatingPresetName("");
                      }
                    }
                  }}
                  placeholder="Nama preset (mis. Logo Gereja)"
                  className="flex-1 min-w-[180px] bg-input-bg text-text border border-white/15 rounded-[6px] px-2 py-1 text-[11px] outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (onSavePreset(floatingPresetName)) {
                      setFloatingPresetName("");
                    }
                  }}
                  className="px-2.5 py-1 rounded-[6px] bg-primary hover:bg-primary-hover text-white text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Simpan
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1 max-h-[82px] overflow-y-auto operator-scroll">
                {presets.length === 0 ? (
                  <span className="text-[10.5px] text-muted py-0.5">
                    Belum ada preset tersimpan.
                  </span>
                ) : (
                  presets.map((p, idx) => (
                    <div
                      key={`${p.name}-${idx}`}
                      className="inline-flex items-center bg-white/8 border border-white/12 rounded-[6px] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => onLoadPreset(p)}
                        className="px-2 py-0.5 text-[10.5px] text-text hover:text-[#60a5fa] cursor-pointer whitespace-nowrap tabular-nums"
                      >
                        {p.name} ({Math.round(p.crop.width)}×
                        {Math.round(p.crop.height)})
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePreset(idx)}
                        title="Hapus preset"
                        className="px-1.5 py-0.5 text-[11px] text-muted hover:text-[#f87171] hover:bg-white/5 cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full-viewport Source Window + Live Floating Viewfinder */}
      {!hasSource ? (
        <div className="text-center text-muted max-w-[340px]">
          <p className="text-[15px] font-semibold text-[#cbd5e1] mb-1.5">
            Pilih sumber di dock floating di atas
          </p>
          <p className="text-[12px] leading-[1.5]">
            Tangkap jendela Zoom atau unggah gambar, lalu tarik bingkai merah
            untuk menampilkan area pilihan ke proyektor.
          </p>
        </div>
      ) : (
        <div
          ref={frameWrapRef}
          className="relative inline-block shadow-[0_22px_56px_rgba(0,0,0,0.68)] leading-none"
          style={{
            width: dispSize.width || "auto",
            height: dispSize.height || "auto",
          }}
        >
          {liveStream ? (
            <video
              ref={videoRef}
              muted
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  onMediaDimensions(v.videoWidth, v.videoHeight);
                }
              }}
              style={{
                width: dispSize.width || undefined,
                height: dispSize.height || undefined,
                ...mediaClipStyle,
              }}
              className="block max-w-full max-h-full pointer-events-none object-fill"
            />
          ) : (
            previewUrl && (
              <img
                src={previewUrl}
                alt="Jendela sumber aktif"
                draggable={false}
                referrerPolicy="no-referrer"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    onMediaDimensions(img.naturalWidth, img.naturalHeight);
                  }
                }}
                style={{
                  width: dispSize.width || undefined,
                  height: dispSize.height || undefined,
                  ...mediaClipStyle,
                }}
                className="block max-w-full max-h-full pointer-events-none"
              />
            )
          )}

          {dispSize.width > 0 && dispSize.height > 0 && (
            <>
              <div
                className="absolute pointer-events-none bg-black/32"
                style={{
                  left: 0,
                  top: 0,
                  width: dispSize.width,
                  height: boxTop,
                }}
              />
              <div
                className="absolute pointer-events-none bg-black/32"
                style={{
                  left: 0,
                  top: boxTop + boxHeight,
                  width: dispSize.width,
                  height: Math.max(0, dispSize.height - (boxTop + boxHeight)),
                }}
              />
              <div
                className="absolute pointer-events-none bg-black/32"
                style={{
                  left: 0,
                  top: boxTop,
                  width: boxLeft,
                  height: boxHeight,
                }}
              />
              <div
                className="absolute pointer-events-none bg-black/32"
                style={{
                  left: boxLeft + boxWidth,
                  top: boxTop,
                  width: Math.max(0, dispSize.width - (boxLeft + boxWidth)),
                  height: boxHeight,
                }}
              />

              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`absolute touch-none ${
                  overlayLocked ? "pointer-events-none" : "cursor-move"
                }`}
                style={{
                  left: boxLeft,
                  top: boxTop,
                  width: boxWidth,
                  height: boxHeight,
                  border: `${overlayLocked ? 2 : 1.5}px solid ${accentHex}`,
                  boxShadow: isDragging
                    ? `0 0 0 1px rgba(0,0,0,0.6), 0 0 20px ${accentHex}44`
                    : "0 0 0 1px rgba(0,0,0,0.6)",
                }}
              >
                <span
                  className="absolute -top-[2px] -left-[2px] w-4 h-4 border-t-[3px] border-l-[3px] pointer-events-none"
                  style={{ borderColor: accentHex }}
                />
                <span
                  className="absolute -top-[2px] -right-[2px] w-4 h-4 border-t-[3px] border-r-[3px] pointer-events-none"
                  style={{ borderColor: accentHex }}
                />
                <span
                  className="absolute -bottom-[2px] -left-[2px] w-4 h-4 border-b-[3px] border-l-[3px] pointer-events-none"
                  style={{ borderColor: accentHex }}
                />
                <span
                  className="absolute -bottom-[2px] -right-[2px] w-4 h-4 border-b-[3px] border-r-[3px] pointer-events-none"
                  style={{ borderColor: accentHex }}
                />

                {!overlayLocked && isDragging && (
                  <>
                    <div className="absolute inset-y-0 left-1/3 border-l border-dashed border-white/35 pointer-events-none" />
                    <div className="absolute inset-y-0 left-2/3 border-l border-dashed border-white/35 pointer-events-none" />
                    <div className="absolute inset-x-0 top-1/3 border-t border-dashed border-white/35 pointer-events-none" />
                    <div className="absolute inset-x-0 top-2/3 border-t border-dashed border-white/35 pointer-events-none" />
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-px bg-white/70 pointer-events-none" />
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-3.5 w-px bg-white/70 pointer-events-none" />
                  </>
                )}

                {!overlayLocked && (
                  <div className="absolute -top-[24px] left-0 text-white text-[10px] font-bold px-2 py-[2px] rounded-[5px] leading-[1.4] whitespace-nowrap pointer-events-none tabular-nums shadow-md bg-crop">
                    {wRound} × {hRound} · {ratioLabel}
                  </div>
                )}

                {!overlayLocked &&
                  HANDLES.map((h) => (
                    <div
                      key={h.dir}
                      data-dir={h.dir}
                      className={`absolute w-3 h-3 bg-white border-2 border-crop rounded-[3px] shadow-sm transition-transform hover:scale-125 ${h.className}`}
                    />
                  ))}
              </div>
            </>
          )}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 px-3.5 py-2 rounded-[8px] text-[12px] shadow-[0_10px_28px_rgba(0,0,0,0.5)] border z-50 ${
            toast.isError
              ? "bg-[#7f1d1d] border-danger text-[#f9fafb]"
              : "bg-[#1f2937] border-[#374151] text-[#f9fafb]"
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
