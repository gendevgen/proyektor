import React, { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";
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
  standalone = false,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frozenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Sync loaded image when sourceUrl changes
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

  // Attach MediaStream to hidden offscreen video for smooth live canvas cropping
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

  // Capture a freeze frame snapshot when entering frozen state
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

  // Continuous render loop matching projector.html & win32_dwm.rs math
  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const vw = Math.max(1, container.clientWidth);
        const vh = Math.max(1, container.clientHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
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
        standalone && clickThrough ? "cursor-none" : ""
      }`}
    >
      <canvas
        ref={canvasRef}
        className={`w-full h-full block ${clickThrough ? "pointer-events-none" : ""}`}
      />

      {/* Subtle operator overlay controls (hover-revealed in standalone mode) */}
      <div
        className={`fixed top-3 right-3 z-50 flex items-center gap-2 transition-opacity ${
          standalone ? "opacity-0 hover:opacity-100" : "opacity-90 hover:opacity-100"
        }`}
      >
        {monitorLabel && (
          <span className="px-2.5 py-1 rounded-[6px] bg-black/75 border border-white/15 text-[11px] text-[#cbd5e1] whitespace-nowrap select-none">
            {monitorLabel}
            {blackout ? " · BLACKOUT" : frozen ? " · FREEZE" : " · LIVE"}
          </span>
        )}
        <button
          type="button"
          onClick={toggleFullscreen}
          title="Layar Penuh"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] bg-[#171a21]/90 hover:bg-[#2563eb] border border-white/15 text-text text-[11.5px] font-semibold transition-colors cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
          <span>{isFullscreen ? "Keluar Penuh" : "Layar Penuh"}</span>
        </button>
        {!standalone && onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Hentikan Proyektor (Esc / Ctrl + P)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] bg-danger/90 hover:bg-danger border border-white/15 text-white text-[11.5px] font-semibold transition-colors cursor-pointer"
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
          className="fixed bottom-3 left-3 z-50 px-2.5 py-1 rounded-[6px] bg-[#171a21]/85 hover:bg-[#222733] border border-white/15 text-[11px] text-[#cbd5e1] transition-colors"
        >
          Buka di Tab Proyektor Kedua ↗
        </a>
      )}
    </div>
  );
};
