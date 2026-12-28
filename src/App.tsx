import { useCallback, useEffect, useRef, useState } from "react";
import { Layers } from "lucide-react";
import { FloatingCropStage } from "./components/CropStage";
import { ProjectorCanvas } from "./components/ProjectorCanvas";
import {
  CropPreset,
  CropRect,
  MonitorInfo,
  ProjectionStateMessage,
  ScaleMode,
  SourceWindow,
} from "./types/projector";
import { loadPresets, savePresets } from "./utils/presets";
import {
  BROADCAST_CHANNEL_NAME,
  DEFAULT_SAMPLE_WINDOW,
  clampCrop,
  computeZoomBarTrim,
  detectMonitors,
} from "./utils/projector";

function StandaloneProjectorRoute() {
  const [payload, setPayload] = useState<ProjectionStateMessage>({
    type: "sync",
    active: false,
    sourceUrl: DEFAULT_SAMPLE_WINDOW.previewUrl ?? null,
    sourceWidth: 1280,
    sourceHeight: 720,
    crop: { x: 0, y: 0, width: 1280, height: 720 },
    scaleMode: "fit",
    opacity: 100,
    blackout: false,
    frozen: false,
    clickThrough: true,
    monitorName: "Layar 2 (Proyektor / Extend)",
    monitorWidth: 1920,
    monitorHeight: 1080,
  });

  useEffect(() => {
    document.title = "gendev Crop Proyektor — Output";
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    ch.onmessage = (event: MessageEvent<ProjectionStateMessage>) => {
      if (event.data && event.data.type === "sync") {
        setPayload(event.data);
      }
    };
    ch.postMessage({ type: "hello" });
    return () => ch.close();
  }, []);

  return (
    <div className="w-full h-full bg-black relative">
      {!payload.active ? (
        <div className="w-full h-full flex items-center justify-center text-[#4b5563] text-[13px] select-none">
          Menunggu sinyal dari gendev Crop Proyektor...
        </div>
      ) : (
        <ProjectorCanvas
          sourceUrl={payload.sourceUrl}
          liveStream={null}
          crop={payload.crop}
          scaleMode={payload.scaleMode}
          opacityPct={payload.opacity}
          blackout={payload.blackout}
          frozen={payload.frozen}
          clickThrough={payload.clickThrough}
          monitorLabel={`${payload.monitorName} — ${payload.monitorWidth}×${payload.monitorHeight}`}
          disconnected={Boolean(payload.disconnected)}
          standalone
          onClose={() => {
            if (typeof BroadcastChannel !== "undefined") {
              const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
              ch.postMessage({ type: "close-projector" });
              ch.close();
            }
            setPayload((p) => ({ ...p, active: false }));
          }}
        />
      )}
    </div>
  );
}

function FloatingCropApp() {
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [selectedMonitorId, setSelectedMonitorId] = useState("");
  const [windows, setWindows] = useState<SourceWindow[]>([
    DEFAULT_SAMPLE_WINDOW,
  ]);
  const [selectedWindowId, setSelectedWindowId] = useState(
    DEFAULT_SAMPLE_WINDOW.id
  );
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);
  const [sourceWidth, setSourceWidth] = useState(0);
  const [sourceHeight, setSourceHeight] = useState(0);
  const [crop, setCrop] = useState<CropRect>({
    x: 0,
    y: 0,
    width: 1280,
    height: 720,
  });
  const [scaleMode, setScaleMode] = useState<ScaleMode>("fit");
  const [opacityPct, setOpacityPct] = useState(100);
  const [blackout, setBlackout] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [clickThrough, setClickThrough] = useState(true);
  const [clientAreaOnly, setClientAreaOnly] = useState(false);
  const [projectorLive, setProjectorLive] = useState(false);
  const [dockVisible, setDockVisible] = useState(true);
  const [presets, setPresets] = useState<CropPreset[]>(() => loadPresets());
  const [toast, setToast] = useState<{
    message: string;
    isError: boolean;
  } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const prevSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const liveStreamRef = useRef<MediaStream | null>(null);

  liveStreamRef.current = liveStream;

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const activeWindow =
    windows.find((w) => w.id === selectedWindowId) ?? windows[0] ?? null;
  const activeMonitor =
    monitors.find((m) => m.id === selectedMonitorId) ?? monitors[0] ?? null;
  const hasExternalMonitor = monitors.some((m) => !m.isPrimary);
  const projectorDisconnected = !hasExternalMonitor;
  const activeStream = activeWindow?.kind === "capture" ? liveStream : null;
  const activePreviewUrl =
    activeWindow?.kind === "capture"
      ? null
      : (activeWindow?.previewUrl ?? null);

  useEffect(() => {
    return () => {
      if (liveStreamRef.current) {
        liveStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const refreshMonitors = useCallback(
    async (autoSelectSecondary = false, allowPrompt = false) => {
      const { monitors: detected, usedNativeMultiScreen } =
        await detectMonitors(allowPrompt);
      setMonitors(detected);
      setSelectedMonitorId((prev) => {
        const stillExists = detected.some((m) => m.id === prev);
        if (autoSelectSecondary || !stillExists) {
          const external = detected.find((m) => !m.isPrimary);
          return external ? external.id : (detected[0]?.id ?? "");
        }
        return prev;
      });
      return { count: detected.length, usedNativeMultiScreen };
    },
    []
  );

  useEffect(() => {
    refreshMonitors(true, false);
  }, [refreshMonitors]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channelRef.current = ch;

    const sendCurrent = () => {
      ch.postMessage({
        type: "sync",
        active: projectorLive,
        sourceUrl: activePreviewUrl,
        sourceWidth,
        sourceHeight,
        crop,
        scaleMode,
        opacity: opacityPct,
        blackout,
        frozen,
        clickThrough,
        monitorName: activeMonitor?.name ?? "Proyektor",
        monitorWidth: activeMonitor?.width ?? 1920,
        monitorHeight: activeMonitor?.height ?? 1080,
        disconnected: projectorDisconnected,
      } satisfies ProjectionStateMessage);
    };

    ch.onmessage = (e: MessageEvent<{ type?: string }>) => {
      if (e.data?.type === "hello") {
        sendCurrent();
      } else if (e.data?.type === "close-projector") {
        setProjectorLive(false);
        setBlackout(false);
        setFrozen(false);
        showToast("Layar proyektor ditutup.");
      }
    };

    sendCurrent();

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [
    projectorLive,
    activePreviewUrl,
    sourceWidth,
    sourceHeight,
    crop,
    scaleMode,
    opacityPct,
    blackout,
    frozen,
    clickThrough,
    activeMonitor,
    projectorDisconnected,
    showToast,
  ]);

  const handleActivateExtend = useCallback(async () => {
    const result = await refreshMonitors(true, true);
    if (result.usedNativeMultiScreen && result.count > 1) {
      showToast("Monitor proyektor eksternal berhasil terdeteksi!");
    } else {
      showToast(
        "Mode Extend aktif (browser). Untuk Win+P asli gunakan file .exe Windows."
      );
    }
  }, [refreshMonitors, showToast]);

  const handleMediaDimensions = useCallback(
    (w: number, h: number) => {
      const changed =
        prevSizeRef.current.w !== w || prevSizeRef.current.h !== h;
      prevSizeRef.current = { w, h };
      setSourceWidth(w);
      setSourceHeight(h);
      setWindows((prev) =>
        prev.map((win) =>
          win.id === selectedWindowId ? { ...win, width: w, height: h } : win
        )
      );
      if (changed) {
        setCrop({ x: 0, y: 0, width: w, height: h });
      } else {
        setCrop((prev) => clampCrop(prev, w, h));
      }
    },
    [selectedWindowId]
  );

  const handleCaptureScreen = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast(
        "Browser ini tidak mendukung tangkap layar langsung (getDisplayMedia).",
        true
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });

      if (liveStreamRef.current) {
        liveStreamRef.current.getTracks().forEach((t) => t.stop());
      }

      const track = stream.getVideoTracks()[0];
      const settings = track.getSettings();
      const label = track.label || "Tangkapan Layar / Jendela";
      const captureId = `capture-${Date.now()}`;

      const newWin: SourceWindow = {
        id: captureId,
        title: label,
        width: settings.width || 1280,
        height: settings.height || 720,
        isMinimized: false,
        isZoom: label.toLowerCase().includes("zoom"),
        kind: "capture",
      };

      track.onended = () => {
        setLiveStream((current) => (current === stream ? null : current));
        setWindows((prev) => prev.filter((w) => w.id !== captureId));
        setSelectedWindowId((prev) =>
          prev === captureId ? DEFAULT_SAMPLE_WINDOW.id : prev
        );
        showToast("Sesi tangkapan layar berakhir.");
      };

      setLiveStream(stream);
      setWindows((prev) => [
        newWin,
        ...prev.filter((w) => w.kind !== "capture"),
      ]);
      setSelectedWindowId(captureId);
      showToast("Jendela sumber live terhubung!");
    } catch {
      showToast("Tangkapan layar dibatalkan.", true);
    }
  }, [showToast]);

  const handleUploadImage = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl =
          typeof reader.result === "string" ? reader.result : null;
        if (!dataUrl) return;
        const imgId = `img-${Date.now()}`;
        const lower = file.name.toLowerCase();
        const newWin: SourceWindow = {
          id: imgId,
          title: file.name,
          width: 1280,
          height: 720,
          isMinimized: false,
          isZoom: lower.includes("zoom"),
          kind: "image",
          previewUrl: dataUrl,
        };
        setWindows((prev) => [newWin, ...prev]);
        setSelectedWindowId(imgId);
        showToast(`Gambar "${file.name}" dimuat.`);
      };
      reader.readAsDataURL(file);
    },
    [showToast]
  );

  const handleToggleProjector = useCallback(() => {
    if (projectorLive) {
      setProjectorLive(false);
      setBlackout(false);
      setFrozen(false);
      showToast("Proyektor dihentikan.");
    } else {
      if (!activeWindow) {
        showToast("Pilih sumber terlebih dahulu.", true);
        return;
      }
      if (!selectedMonitorId) {
        showToast("Monitor proyektor belum dipilih.", true);
        return;
      }
      setProjectorLive(true);
      showToast("Tampilan crop tayang di proyektor!");
    }
  }, [projectorLive, activeWindow, selectedMonitorId, showToast]);

  const handleToggleBlackout = useCallback(() => {
    setBlackout((prev) => !prev);
  }, []);

  const handleToggleFreeze = useCallback(() => {
    setFrozen((prev) => {
      const next = !prev;
      if (next) setBlackout(false);
      return next;
    });
  }, []);

  const handleZoomPreset = useCallback(() => {
    if (!sourceWidth || !sourceHeight) return;
    setCrop(computeZoomBarTrim(sourceWidth, sourceHeight, clientAreaOnly));
    showToast("Toolbar Zoom dipotong.");
  }, [sourceWidth, sourceHeight, clientAreaOnly, showToast]);

  const handleSavePreset = useCallback(
    (rawName: string): boolean => {
      const name = rawName.trim();
      if (!name) {
        showToast("Isi nama preset terlebih dahulu.", true);
        return false;
      }
      const next: CropPreset[] = [
        ...presets,
        {
          name,
          scaleMode,
          crop: {
            x: Math.round(crop.x),
            y: Math.round(crop.y),
            width: Math.round(crop.width),
            height: Math.round(crop.height),
          },
        },
      ];
      setPresets(next);
      savePresets(next);
      showToast(`Preset "${name}" disimpan.`);
      return true;
    },
    [presets, scaleMode, crop, showToast]
  );

  const handleLoadPreset = useCallback(
    (preset: CropPreset) => {
      setScaleMode(preset.scaleMode || "fit");
      setCrop(clampCrop({ ...preset.crop }, sourceWidth, sourceHeight));
      showToast(`Preset "${preset.name}" diterapkan.`);
    },
    [sourceWidth, sourceHeight, showToast]
  );

  const handleDeletePreset = useCallback(
    (index: number) => {
      const next = presets.filter((_, i) => i !== index);
      setPresets(next);
      savePresets(next);
    },
    [presets]
  );

  const handleOpenProjectorTab = useCallback(() => {
    const url = `${window.location.origin}${window.location.pathname}#projector`;
    navigator.clipboard?.writeText(url).catch(() => {});
    showToast("Buka tab baru ke #projector (tautan disalin).");
  }, [showToast]);

  // Global shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isField =
        target?.tagName === "INPUT" || target?.tagName === "SELECT";
      if (isField || !e.ctrlKey) return;
      const key = e.key.toLowerCase();
      if (key === "p") {
        e.preventDefault();
        handleToggleProjector();
      } else if (key === "b") {
        e.preventDefault();
        handleToggleBlackout();
      } else if (key === "f") {
        e.preventDefault();
        handleToggleFreeze();
      } else if (key === "g") {
        e.preventDefault();
        setDockVisible((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleToggleProjector, handleToggleBlackout, handleToggleFreeze]);

  return (
    <div className="w-full h-full relative bg-[#0b0d11] text-text overflow-hidden">
      <FloatingCropStage
        windows={windows}
        selectedWindowId={selectedWindowId}
        onSelectWindow={setSelectedWindowId}
        onCaptureScreen={handleCaptureScreen}
        onUploadImage={handleUploadImage}
        isLiveCaptureActive={Boolean(liveStream)}
        monitors={monitors}
        selectedMonitorId={selectedMonitorId}
        onSelectMonitor={setSelectedMonitorId}
        onRefreshMonitors={() => {
          refreshMonitors(false, false);
          showToast("Daftar layar diperbarui.");
        }}
        onActivateExtend={handleActivateExtend}
        onOpenProjectorTab={handleOpenProjectorTab}
        projectorDisconnected={projectorDisconnected}
        previewUrl={activePreviewUrl}
        liveStream={activeStream}
        sourceTitle={activeWindow?.title ?? "Jendela Sumber"}
        sourceWidth={sourceWidth}
        sourceHeight={sourceHeight}
        crop={crop}
        scaleMode={scaleMode}
        opacityPct={opacityPct}
        clickThrough={clickThrough}
        clientAreaOnly={clientAreaOnly}
        dockVisible={dockVisible}
        projectorLive={projectorLive}
        frozen={frozen}
        blackout={blackout}
        onChangeCrop={setCrop}
        onChangeScaleMode={setScaleMode}
        onChangeOpacityPct={setOpacityPct}
        onToggleClickThrough={setClickThrough}
        onToggleClientArea={setClientAreaOnly}
        onZoomPreset={handleZoomPreset}
        onCloseDock={() => setDockVisible(false)}
        onToggleProjector={handleToggleProjector}
        onToggleFreeze={handleToggleFreeze}
        onToggleBlackout={handleToggleBlackout}
        onMediaDimensions={handleMediaDimensions}
        presets={presets}
        onSavePreset={handleSavePreset}
        onLoadPreset={handleLoadPreset}
        onDeletePreset={handleDeletePreset}
        toast={toast}
      />

      {/* Minimal re-open button when floating dock is closed in web mode */}
      {!dockVisible && (
        <button
          type="button"
          onClick={() => setDockVisible(true)}
          className="fixed top-4 right-4 z-50 inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] bg-[#13161c]/95 hover:bg-[#1f242e] border border-white/15 text-text text-[12px] font-semibold shadow-[0_10px_28px_rgba(0,0,0,0.6)] cursor-pointer transition-colors"
        >
          <Layers className="w-3.5 h-3.5 text-[#60a5fa]" />
          <span>Buka Floating</span>
        </button>
      )}

      {projectorLive && (
        <ProjectorCanvas
          sourceUrl={activePreviewUrl}
          liveStream={activeStream}
          crop={crop}
          scaleMode={scaleMode}
          opacityPct={opacityPct}
          blackout={blackout}
          frozen={frozen}
          clickThrough={clickThrough}
          disconnected={projectorDisconnected}
          monitorLabel={
            activeMonitor
              ? `${activeMonitor.name} — ${activeMonitor.width}×${activeMonitor.height}`
              : undefined
          }
          onClose={handleToggleProjector}
        />
      )}
    </div>
  );
}

export default function App() {
  const [isProjectorRoute, setIsProjectorRoute] = useState(
    () => window.location.hash === "#projector"
  );

  useEffect(() => {
    const onHash = () => {
      setIsProjectorRoute(window.location.hash === "#projector");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (isProjectorRoute) {
    return <StandaloneProjectorRoute />;
  }

  return <FloatingCropApp />;
}
