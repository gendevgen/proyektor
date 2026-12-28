import React, { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, X, Unplug } from "lucide-react";
import { CropRect, ScaleMode } from "../types/projector";
import { computeBlitRects } from "../utils/projector";

interface ProjectorCanvasProps {
  sourceUrl: string | null;
  liveStream: MediaStream | null;
  crop: CropRect;
  scaleMode: ScaleMode;
  opacityPct: number;
  blackout: boolean;
  frozen: boolean;
  clickThrough: boolean;
  monitorLabel?: string;
  disconnected?: boolean;
  standalone?: boolean;
  onClose?: () => void;
}

export const ProjectorCanvas: React.FC<ProjectorCanvasProps> = ({
  sourceUrl,
  liveStream,
  crop,
  scaleMode,
  opacityPct,
  blackout,
  frozen,
  clickThrough,
  monitorLabel,
  disconnected = false,
  standalone = false,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frozenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // When projector is disconnected, never trap the operator behind click-through
  const effectiveClickThrough = clickThrough && !disconnected;

  useEffect(() => {
    if (!sourceUrl || liveStream) {
      imageRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imageRef.current = img;
    };
    img.src = sourceUrl;
  }, [sourceUrl, liveStream]);

  useEffect(() => {
    if (!liveStream) {
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      return;
    }
    if (!videoRef.current) {
      videoRef.current = document.createElement("video");
      videoRef.current.muted = true;
      videoRef.current.playsInline = true;
    }
    videoRef.current.srcObject = liveStream;
    videoRef.current.play().catch(() => {});
  }, [liveStream]);

  useEffect(() => {
    if (!frozen) {
      frozenCanvasRef.current = null;
      return;
    }
    const sourceEl = liveStream ? videoRef.current : imageRef.current;
    if (!sourceEl) return;
    const sw =
      sourceEl instanceof HTMLVideoElement
        ? sourceEl.videoWidth
        : sourceEl.naturalWidth;
    const sh =
      sourceEl instanceof HTMLVideoElement
        ? sourceEl.videoHeight
        : sourceEl.naturalHeight;
    if (sw <= 0 || sh <= 0) return;

    const snap = document.createElement("canvas");
    snap.width = sw;
    snap.height = sh;
    const sctx = snap.getContext("2d");
    if (sctx) {
      sctx.drawImage(sourceEl, 0, 0, sw, sh);
      frozenCanvasRef.current = snap;
    }
  }, [frozen, liveStream]);

  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const vw = Math.max(1, container.clientWidth);
        const vh = Math.max(1, container.clientHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        if (
          canvas.width !== Math.round(vw * dpr) ||
          canvas.height !== Math.round(vh * dpr)
        ) {
          canvas.width = Math.round(vw * dpr);
          canvas.height = Math.round(vh * dpr);
        }

        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, vw, vh);

          if (!blackout) {
            const drawEl =
              frozen && frozenCanvasRef.current
                ? frozenCanvasRef.current
                : liveStream
                  ? videoRef.current
                  : imageRef.current;

            if (drawEl) {
              const imgW =
                drawEl instanceof HTMLVideoElement
                  ? drawEl.videoWidth
                  : drawEl instanceof HTMLImageElement
                    ? drawEl.naturalWidth
                    : drawEl.width;
              const imgH =
                drawEl instanceof HTMLVideoElement
                  ? drawEl.videoHeight
                  : drawEl instanceof HTMLImageElement
                    ? drawEl.naturalHeight
                    : drawEl.height;

              if (imgW > 0 && imgH > 0) {
                const { sx, sy, sw, sh, dx, dy, dw, dh } = computeBlitRects(
                  crop,
                  imgW,
                  imgH,
                  vw,
                  vh,
                  scaleMode
                );
                ctx.globalAlpha = Math.max(0.1, Math.min(1, opacityPct / 100));
                ctx.drawImage(drawEl, sx, sy, sw, sh, dx, dy, dw, dh);
                ctx.globalAlpha = 1;
              }
            }
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [blackout, crop, frozen, liveStream, opacityPct, scaleMode]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by sandbox policy
    }
  };

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-50 bg-black flex flex-col ${
        standalone && effectiveClickThrough ? "cursor-none" : ""
      }`}
    >
      <canvas
        ref={canvasRef}
        className={`w-full h-full block ${
          effectiveClickThrough ? "pointer-events-none" : ""
        }`}
      />

      {/* Fail-safe close bar shown automatically when projector is not detected */}
      {disconnected && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 px-4 py-2 rounded-[12px] bg-[#13161c]/95 backdrop-blur-md border border-danger/60 shadow-[0_14px_38px_rgba(0,0,0,0.75)]">
          <div className="flex items-center gap-2 text-[12px] text-[#fecaca] font-semibold whitespace-nowrap">
            <Unplug className="w-4 h-4 text-[#f87171] shrink-0" />
            <span>Proyektor tidak terdeteksi</span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] bg-danger hover:bg-[#b91c1c] text-white text-[12px] font-bold transition-colors whitespace-nowrap cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Tutup Layar Proyektor</span>
            </button>
          )}
        </div>
      )}

      {/* Subtle operator overlay controls (always visible in preview, hover-only in connected standalone) */}
      <div
        className={`fixed top-3 right-3 z-50 flex items-center gap-2 transition-opacity ${
          standalone && !disconnected
            ? "opacity-0 hover:opacity-100"
            : "opacity-90 hover:opacity-100"
        }`}
      >
        {monitorLabel && (
          <span className="px-2.5 py-1 rounded-[7px] bg-black/75 backdrop-blur-sm border border-white/15 text-[11px] text-[#cbd5e1] whitespace-nowrap select-none">
            {monitorLabel}
            {blackout ? " · BLACKOUT" : frozen ? " · FREEZE" : " · LIVE"}
          </span>
        )}
        <button
          type="button"
          onClick={toggleFullscreen}
          title="Layar Penuh"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[7px] bg-[#171a21]/90 hover:bg-[#2563eb] border border-white/15 text-text text-[11.5px] font-semibold transition-colors cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
          <span>{isFullscreen ? "Keluar Penuh" : "Layar Penuh"}</span>
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Hentikan Proyektor (Esc / Ctrl + P)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] bg-danger/90 hover:bg-danger border border-white/15 text-white text-[11.5px] font-semibold transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Tutup</span>
          </button>
        )}
      </div>

      {/* Discrete link for secondary tab display without window.open */}
      {!standalone && (
        <a
          href="#projector"
          target="_blank"
          rel="noopener noreferrer"
          className="fixed bottom-3 left-3 z-50 px-2.5 py-1 rounded-[7px] bg-[#171a21]/85 hover:bg-[#222733] border border-white/15 text-[11px] text-[#cbd5e1] transition-colors"
        >
          Buka di Tab Proyektor Kedua ↗
        </a>
      )}
    </div>
  );
};
