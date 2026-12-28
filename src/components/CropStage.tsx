import React, { useCallback, useEffect, useRef, useState } from "react";
import { CropRect } from "../types/projector";
import { clampCrop, MIN_CROP_SIZE } from "../utils/projector";

interface CropStageProps {
  previewUrl: string | null;
  liveStream: MediaStream | null;
  sourceWidth: number;
  sourceHeight: number;
  crop: CropRect;
  clientAreaOnly: boolean;
  onChangeCrop: (next: CropRect) => void;
  onZoomPreset: () => void;
  onResetCrop: () => void;
  onMediaDimensions: (w: number, h: number) => void;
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

export const CropStage: React.FC<CropStageProps> = ({
  previewUrl,
  liveStream,
  sourceWidth,
  sourceHeight,
  crop,
  clientAreaOnly,
  onChangeCrop,
  onZoomPreset,
  onResetCrop,
  onMediaDimensions,
  toast,
}) => {
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [dispSize, setDispSize] = useState({ width: 0, height: 0 });
  const dragRef = useRef<{
    dir: HandleDir;
    startX: number;
    startY: number;
    origCrop: CropRect;
  } | null>(null);

  const hasSource = Boolean(liveStream || previewUrl);

  // Attach live MediaStream when capturing a real window/tab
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

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sourceWidth || !sourceHeight) return;
    const target = e.target as HTMLElement;
    const dir = (target.dataset?.dir as HandleDir) || "move";
    dragRef.current = {
      dir,
      startX: e.clientX,
      startY: e.clientY,
      origCrop: { ...crop },
    };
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
    }

    onChangeCrop(clampCrop({ x, y, width, height }, sourceWidth, sourceHeight));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const updateNumericField = (field: keyof CropRect, rawVal: string) => {
    const parsed = Number(rawVal);
    const value = Number.isFinite(parsed) ? parsed : 0;
    const next: CropRect = { ...crop, [field]: value };
    onChangeCrop(clampCrop(next, sourceWidth, sourceHeight));
  };

  // Optional subtle client-area frame inset visual when toggled
  const mediaClipStyle = clientAreaOnly
    ? { clipPath: "inset(2% 0.5% 0% 0.5%)" }
    : undefined;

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
            Crop: {wRound} × {hRound} px
          </span>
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
              Lalu tarik kotak merah untuk memilih tepat area yang akan tampil
              di proyektor.
            </p>
          </div>
        ) : (
          <div
            className="relative inline-block shadow-[0_18px_48px_rgba(0,0,0,0.6)] border border-[#2b3140] leading-none"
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

            {/* Dimmed areas outside crop box */}
            {dispSize.width > 0 && dispSize.height > 0 && (
              <>
                <div
                  className="absolute bg-black/58 pointer-events-none"
                  style={{
                    left: 0,
                    top: 0,
                    width: dispSize.width,
                    height: boxTop,
                  }}
                />
                <div
                  className="absolute bg-black/58 pointer-events-none"
                  style={{
                    left: 0,
                    top: boxTop + boxHeight,
                    width: dispSize.width,
                    height: Math.max(0, dispSize.height - (boxTop + boxHeight)),
                  }}
                />
                <div
                  className="absolute bg-black/58 pointer-events-none"
                  style={{
                    left: 0,
                    top: boxTop,
                    width: boxLeft,
                    height: boxHeight,
                  }}
                />
                <div
                  className="absolute bg-black/58 pointer-events-none"
                  style={{
                    left: boxLeft + boxWidth,
                    top: boxTop,
                    width: Math.max(0, dispSize.width - (boxLeft + boxWidth)),
                    height: boxHeight,
                  }}
                />

                {/* Interactive Red Crop Box */}
                <div
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="absolute border-2 border-crop shadow-[0_0_0_1px_rgba(0,0,0,0.65)] cursor-move touch-none"
                  style={{
                    left: boxLeft,
                    top: boxTop,
                    width: boxWidth,
                    height: boxHeight,
                  }}
                >
                  <div className="absolute -top-[22px] -left-[2px] bg-crop text-white text-[10px] font-bold px-1.5 py-[2px] rounded-t-[4px] leading-[1.4] whitespace-nowrap pointer-events-none tabular-nums">
                    {wRound} × {hRound}
                  </div>
                  {HANDLES.map((h) => (
                    <div
                      key={h.dir}
                      data-dir={h.dir}
                      className={`absolute w-3 h-3 bg-white border-2 border-crop rounded-[3px] ${h.className}`}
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
          Ctrl+P Proyektor &bull; Ctrl+B Hitam &bull; Ctrl+F Beku &bull; Ctrl+R
          Refresh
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
