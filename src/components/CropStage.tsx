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
} from "lucide-react";
import { CropPreset, CropRect, ScaleMode } from "../types/projector";
import {
  AspectPreset,
  MIN_CROP_SIZE,
  applyAspectRatio,
  clampCrop,
  formatAspectRatio,
} from "../utils/projector";

interface CropStageProps {
  previewUrl: string | null;
  liveStream: MediaStream | null;
  sourceTitle: string;
  sourceWidth: number;
  sourceHeight: number;
  crop: CropRect;
  scaleMode: ScaleMode;
  clientAreaOnly: boolean;
  floatingCropActive: boolean;
  projectorLive: boolean;
  frozen: boolean;
  blackout: boolean;
  onChangeCrop: (next: CropRect) => void;
  onChangeScaleMode: (mode: ScaleMode) => void;
  onZoomPreset: () => void;
  onResetCrop: () => void;
  onToggleFloatingCrop: () => void;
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

export const CropStage: React.FC<CropStageProps> = ({
  previewUrl,
  liveStream,
  sourceTitle,
  sourceWidth,
  sourceHeight,
  crop,
  scaleMode,
  clientAreaOnly,
  floatingCropActive,
  projectorLive,
  frozen,
  blackout,
  onChangeCrop,
  onChangeScaleMode,
  onZoomPreset,
  onResetCrop,
  onToggleFloatingCrop,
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

  const [dispSize, setDispSize] = useState({ width: 0, height: 0 });
  const [overlayLocked, setOverlayLocked] = useState(false);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showPresets, setShowPresets] = useState(false);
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

  useEffect(() => {
    if (!floatingCropActive) {
      setOverlayLocked(false);
      setToolbarCollapsed(false);
      setShowAdvanced(false);
      setShowPresets(false);
      setFloatingPresetName("");
      setToolbarPos(null);
    }
  }, [floatingCropActive]);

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
    const availW = Math.max(200, rect.width - 36);
    const availH = Math.max(160, rect.height - 36);
    const scale = Math.min(availW / sourceWidth, availH / sourceHeight, 1);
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

  // Arrow-key precision nudge while floating crop is open & unlocked
  useEffect(() => {
    if (!floatingCropActive || overlayLocked || !sourceWidth || !sourceHeight) {
      return;
    }
    const onArrow = (e: KeyboardEvent) => {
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
    window.addEventListener("keydown", onArrow);
    return () => window.removeEventListener("keydown", onArrow);
  }, [floatingCropActive, overlayLocked, crop, sourceWidth, sourceHeight, onChangeCrop]);

  const sx = sourceWidth > 0 ? dispSize.width / sourceWidth : 0;
  const sy = sourceHeight > 0 ? dispSize.height / sourceHeight : 0;

  const boxLeft = Math.round(crop.x * sx);
  const boxTop = Math.round(crop.y * sy);
  const boxWidth = Math.max(1, Math.round(crop.width * sx));
  const boxHeight = Math.max(1, Math.round(crop.height * sy));

  const wRound = Math.round(crop.width);
  const hRound = Math.round(crop.height);
  const xRound = Math.round(crop.x);
  const yRound = Math.round(crop.y);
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

  // Drag handler for floating mini-dock
  const handleToolbarDragStart = (e: React.PointerEvent<HTMLButtonElement>) => {
    const tb = toolbarRef.current;
    const fw = frameWrapRef.current;
    if (!tb || !fw) return;
    const tbRect = tb.getBoundingClientRect();
    const fwRect = fw.getBoundingClientRect();
    tbDragRef.current = {
      offsetX: e.clientX - tbRect.left,
      offsetY: e.clientY - tbRect.top,
    };
    setToolbarPos({
      x: tbRect.left - fwRect.left,
      y: tbRect.top - fwRect.top,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const handleToolbarDragMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = tbDragRef.current;
    const tb = toolbarRef.current;
    const fw = frameWrapRef.current;
    if (!d || !tb || !fw) return;
    const fwRect = fw.getBoundingClientRect();
    const maxLeft = Math.max(4, fwRect.width - tb.offsetWidth - 4);
    const maxTop = Math.max(4, fwRect.height - tb.offsetHeight - 4);
    const x = Math.max(4, Math.min(maxLeft, e.clientX - fwRect.left - d.offsetX));
    const y = Math.max(4, Math.min(maxTop, e.clientY - fwRect.top - d.offsetY));
    setToolbarPos({ x, y });
  };

  const handleToolbarDragEnd = () => {
    tbDragRef.current = null;
  };

  const updateNumericField = (field: keyof CropRect, rawVal: string) => {
    const parsed = Number(rawVal);
    const value = Number.isFinite(parsed) ? parsed : 0;
    const next: CropRect = { ...crop, [field]: value };
    onChangeCrop(clampCrop(next, sourceWidth, sourceHeight));
  };

  const mediaClipStyle = clientAreaOnly
    ? { clipPath: "inset(2% 0.5% 0% 0.5%)" }
    : undefined;

  const accentHex = overlayLocked ? "#22c55e" : "#ff3b30";

  return (
    <section className="flex flex-col min-w-0 min-h-0 relative">
      {/* Stage Toolbar */}
      <div className="h-[44px] shrink-0 px-3.5 flex items-center justify-between border-b border-panel-border bg-topbar select-none">
        <div className="text-[12px] text-muted flex items-center gap-2 tabular-nums">
          <span>
            {hasSource && sourceWidth > 0
              ? `Sumber: ${sourceWidth} × ${sourceHeight} px`
              : "Belum ada preview"}
          </span>
          <span aria-hidden="true">&bull;</span>
          <span>
            Crop: {wRound} × {hRound} px ({ratioLabel})
          </span>
          {floatingCropActive && (
            <>
              <span aria-hidden="true">&bull;</span>
              <span className="text-[#fca5a5] font-semibold">
                Overlay Floating Aktif
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onZoomPreset}
            className="px-2.5 py-[5px] rounded-[7px] bg-[#222733] hover:bg-[#2b3140] border border-[#2f3646] text-text text-[11.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            Potong Bar Zoom
          </button>
          <button
            type="button"
            onClick={onResetCrop}
            className="px-2.5 py-[5px] rounded-[7px] bg-[#222733] hover:bg-[#2b3140] border border-[#2f3646] text-text text-[11.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            Reset Full
          </button>
        </div>
      </div>

      {/* Interactive Crop Canvas */}
      <div
        ref={stageWrapRef}
        className="flex-1 min-h-0 stage-dot-grid flex items-center justify-center overflow-hidden p-[18px] relative select-none"
      >
        {!hasSource ? (
          <div className="text-center text-muted max-w-[340px]">
            <p className="text-[15px] font-semibold text-[#cbd5e1] mb-1.5">
              Pilih jendela Zoom di sebelah kiri
            </p>
            <p className="text-[12px] leading-[1.5]">
              Lalu tarik bingkai viewfinder untuk memilih tepat area yang akan
              tampil di proyektor.
            </p>
          </div>
        ) : (
          <div
            ref={frameWrapRef}
            className={`relative inline-block shadow-[0_18px_48px_rgba(0,0,0,0.6)] leading-none ${
              floatingCropActive
                ? "ring-1 ring-crop/60"
                : "border border-[#2b3140]"
            }`}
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
                  alt="Preview jendela sumber"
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

            {/* Modern Glassmorphism Floating Dock right on top of the source window */}
            {floatingCropActive && (
              <div
                ref={toolbarRef}
                style={
                  toolbarPos
                    ? { left: toolbarPos.x, top: toolbarPos.y }
                    : { left: "50%", top: 12, transform: "translateX(-50%)" }
                }
                className="absolute z-30 flex flex-col items-stretch rounded-[12px] bg-[#0f131a]/88 backdrop-blur-md border border-white/15 shadow-[0_14px_38px_rgba(0,0,0,0.68),0_0_0_1px_rgba(255,255,255,0.04)] overflow-hidden"
              >
                <div className="flex items-center gap-1 px-2 py-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    onPointerDown={handleToolbarDragStart}
                    onPointerMove={handleToolbarDragMove}
                    onPointerUp={handleToolbarDragEnd}
                    onPointerCancel={handleToolbarDragEnd}
                    title="Geser posisi dock floating"
                    className="inline-flex items-center gap-1 pr-1.5 mr-0.5 border-r border-white/12 text-[11px] font-bold text-[#e2e8f0] cursor-grab active:cursor-grabbing"
                  >
                    <GripVertical className="w-3.5 h-3.5 text-muted" />
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        projectorLive
                          ? blackout
                            ? "bg-danger"
                            : frozen
                              ? "bg-warn"
                              : "bg-[#22c55e] animate-pulse"
                          : "bg-muted"
                      }`}
                    />
                    <span className="max-w-[116px] truncate">{sourceTitle}</span>
                  </button>

                  {!toolbarCollapsed && (
                    <>
                      <button
                        type="button"
                        onClick={() => setOverlayLocked((v) => !v)}
                        title={
                          overlayLocked
                            ? "Buka kunci untuk geser/ubah ukuran kotak crop"
                            : "Kunci bingkai agar klik tembus langsung ke Zoom"
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer ${
                          overlayLocked
                            ? "bg-[#0f766e] text-white"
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
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-[7px] bg-white/8 hover:bg-white/14 text-text text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <Scissors className="w-3 h-3" />
                        <span>Trim</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowAdvanced((v) => !v);
                          setShowPresets(false);
                        }}
                        title="Rasio aspek & mode skala"
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer ${
                          showAdvanced
                            ? "bg-primary/25 text-[#93c5fd] border border-primary/40"
                            : "bg-white/8 hover:bg-white/14 text-text"
                        }`}
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        <span>{aspectPreset === "free" ? "Rasio" : aspectPreset}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowPresets((v) => !v);
                          setShowAdvanced(false);
                        }}
                        title="Simpan atau muat preset crop langsung dari floating"
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer ${
                          showPresets
                            ? "bg-accent/30 text-[#5eead4] border border-accent/50"
                            : "bg-white/8 hover:bg-white/14 text-text"
                        }`}
                      >
                        <Bookmark className="w-3 h-3" />
                        <span>Preset</span>
                      </button>

                      <div className="w-px h-4 bg-white/12 mx-0.5" />

                      <button
                        type="button"
                        onClick={onToggleFreeze}
                        title="Bekukan frame (Ctrl + F)"
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer ${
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
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer ${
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
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-colors cursor-pointer ${
                          projectorLive
                            ? "bg-[#16a34a] text-white"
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
                      setShowAdvanced(false);
                      setShowPresets(false);
                    }}
                    title={toolbarCollapsed ? "Perluas dock" : "Ciutkan dock"}
                    className="inline-flex items-center justify-center w-6 h-6 rounded-[6px] text-muted hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {toolbarCollapsed ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleFloatingCrop}
                    title="Tutup Overlay Floating (Ctrl + G)"
                    className="inline-flex items-center justify-center w-6 h-6 rounded-[6px] text-muted hover:text-white hover:bg-danger/80 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Expandable quick aspect & scale strip */}
                {!toolbarCollapsed && showAdvanced && (
                  <div className="px-2.5 py-1.5 border-t border-white/10 bg-black/25 flex items-center gap-2 text-[10.5px] whitespace-nowrap">
                    <span className="text-muted">Rasio:</span>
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
                    <span className="text-muted">Skala:</span>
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
                    <span className="ml-auto text-muted">
                      Panah: geser 1px (Shift: 10px)
                    </span>
                  </div>
                )}

                {/* Inline Save / Load Preset Drawer */}
                {!toolbarCollapsed && showPresets && (
                  <div className="px-2.5 py-2 border-t border-white/10 bg-black/30 flex flex-col gap-1.5">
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
                        className="flex-1 min-w-[160px] bg-input-bg/95 text-text border border-white/15 rounded-[6px] px-2 py-1 text-[11px] outline-none focus:border-primary"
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

            {/* Dimmed areas outside crop box */}
            {dispSize.width > 0 && dispSize.height > 0 && (
              <>
                <div
                  className={`absolute pointer-events-none transition-colors ${
                    floatingCropActive ? "bg-black/28" : "bg-black/58"
                  }`}
                  style={{
                    left: 0,
                    top: 0,
                    width: dispSize.width,
                    height: boxTop,
                  }}
                />
                <div
                  className={`absolute pointer-events-none transition-colors ${
                    floatingCropActive ? "bg-black/28" : "bg-black/58"
                  }`}
                  style={{
                    left: 0,
                    top: boxTop + boxHeight,
                    width: dispSize.width,
                    height: Math.max(0, dispSize.height - (boxTop + boxHeight)),
                  }}
                />
                <div
                  className={`absolute pointer-events-none transition-colors ${
                    floatingCropActive ? "bg-black/28" : "bg-black/58"
                  }`}
                  style={{
                    left: 0,
                    top: boxTop,
                    width: boxLeft,
                    height: boxHeight,
                  }}
                />
                <div
                  className={`absolute pointer-events-none transition-colors ${
                    floatingCropActive ? "bg-black/28" : "bg-black/58"
                  }`}
                  style={{
                    left: boxLeft + boxWidth,
                    top: boxTop,
                    width: Math.max(0, dispSize.width - (boxLeft + boxWidth)),
                    height: boxHeight,
                  }}
                />

                {/* Modern Viewfinder Crop Box with L-Bracket Corners & Rule-of-Thirds */}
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
                      ? `0 0 0 1px rgba(0,0,0,0.6), 0 0 18px ${accentHex}44`
                      : "0 0 0 1px rgba(0,0,0,0.6)",
                  }}
                >
                  {/* Broadcast L-bracket corner accents */}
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

                  {/* Rule-of-thirds & center crosshair shown cleanly while dragging */}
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

                  {/* Dimension & Aspect Ratio Pill */}
                  <div
                    className={`absolute -top-[24px] left-0 text-white text-[10px] font-bold px-2 py-[2px] rounded-[5px] leading-[1.4] whitespace-nowrap pointer-events-none tabular-nums shadow-md ${
                      overlayLocked ? "bg-[#16a34a]" : "bg-crop"
                    }`}
                  >
                    {overlayLocked
                      ? `TERKUNCI · ${wRound} × ${hRound} · ${ratioLabel}`
                      : `${wRound} × ${hRound} · ${ratioLabel}`}
                  </div>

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
      </div>

      {/* Coordinates Footer */}
      <footer className="h-[48px] shrink-0 px-3.5 flex items-center gap-3 border-t border-panel-border bg-topbar select-none">
        <div className="flex items-center gap-[5px]">
          <label htmlFor="inX" className="text-[11px] text-muted">
            X
          </label>
          <input
            id="inX"
            type="number"
            min={0}
            value={xRound}
            onChange={(e) => updateNumericField("x", e.target.value)}
            className="w-[66px] bg-input-bg text-text border border-panel-border rounded-[6px] px-1.5 py-1 text-[12px] text-right outline-none focus:border-primary tabular-nums"
          />
        </div>
        <div className="flex items-center gap-[5px]">
          <label htmlFor="inY" className="text-[11px] text-muted">
            Y
          </label>
          <input
            id="inY"
            type="number"
            min={0}
            value={yRound}
            onChange={(e) => updateNumericField("y", e.target.value)}
            className="w-[66px] bg-input-bg text-text border border-panel-border rounded-[6px] px-1.5 py-1 text-[12px] text-right outline-none focus:border-primary tabular-nums"
          />
        </div>
        <div className="flex items-center gap-[5px]">
          <label htmlFor="inW" className="text-[11px] text-muted">
            Lebar
          </label>
          <input
            id="inW"
            type="number"
            min={16}
            value={wRound}
            onChange={(e) => updateNumericField("width", e.target.value)}
            className="w-[66px] bg-input-bg text-text border border-panel-border rounded-[6px] px-1.5 py-1 text-[12px] text-right outline-none focus:border-primary tabular-nums"
          />
        </div>
        <div className="flex items-center gap-[5px]">
          <label htmlFor="inH" className="text-[11px] text-muted">
            Tinggi
          </label>
          <input
            id="inH"
            type="number"
            min={16}
            value={hRound}
            onChange={(e) => updateNumericField("height", e.target.value)}
            className="w-[66px] bg-input-bg text-text border border-panel-border rounded-[6px] px-1.5 py-1 text-[12px] text-right outline-none focus:border-primary tabular-nums"
          />
        </div>
        <span className="ml-auto text-[11px] text-muted whitespace-nowrap hidden lg:inline">
          Ctrl+P Proyektor &bull; Ctrl+G Floating &bull; Ctrl+B Hitam &bull;
          Ctrl+F Beku &bull; Ctrl+R Refresh
        </span>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`absolute bottom-[58px] right-4 px-3.5 py-2 rounded-[8px] text-[12px] shadow-[0_10px_28px_rgba(0,0,0,0.45)] border z-40 ${
            toast.isError
              ? "bg-[#7f1d1d] border-danger text-[#f9fafb]"
              : "bg-[#1f2937] border-[#374151] text-[#f9fafb]"
          }`}
        >
          {toast.message}
        </div>
      )}
    </section>
  );
};
