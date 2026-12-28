import { useCallback, useEffect, useRef, useState } from "react";
import { TopBar } from "./components/TopBar";
import { Sidebar } from "./components/Sidebar";
import { CropStage } from "./components/CropStage";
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
          Menunggu sinyal dari Panel Operator gendev Crop Proyektor...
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

function OperatorPanel() {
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
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [projectorLive, setProjectorLive] = useState(false);
  const [floatingCropActive, setFloatingCropActive] = useState(false);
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
    }, 3200);
  }, []);

  const activeWindow =
    windows.find((w) => w.id === selectedWindowId) ?? windows[0] ?? null;
  const activeMonitor =
    monitors.find((m) => m.id === selectedMonitorId) ?? monitors[0] ?? null;
  const hasExternalMonitor = monitors.some((m) => !m.isPrimary);
  const projectorDisconnected = !hasExternalMonitor;
  const activeStream =
    activeWindow?.kind === "capture" ? liveStream : null;
  const activePreviewUrl =
    activeWindow?.kind === "capture"
      ? null
      : (activeWindow?.previewUrl ?? null);

  // Stop MediaStream cleanly on unmount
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

  // Setup BroadcastChannel so optional second browser tab stays synced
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
        "Mode Extend aktif (browser simulasi). Untuk Win+P DisplaySwitch asli gunakan aplikasi desktop Windows."
      );
    }
  }, [refreshMonitors, showToast]);

  const handleMediaDimensions = useCallback((w: number, h: number) => {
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
  }, [selectedWindowId]);

  const handleRefreshWindows = useCallback(() => {
    setWindows((prev) => {
      const sorted = [...prev].sort((a, b) => {
        if (a.isZoom !== b.isZoom) return a.isZoom ? -1 : 1;
        return a.title.toLowerCase().localeCompare(b.title.toLowerCase());
      });
      return sorted;
    });
    showToast("Daftar jendela diperbarui.");
  }, [showToast]);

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

      // Stop previous live stream if any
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
      showToast("Jendela sumber live berhasil dihubungkan!");
    } catch {
      showToast("Tangkapan layar dibatalkan.", true);
    }
  }, [showToast]);

  const handleUploadImage = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : null;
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
        showToast(`Gambar "${file.name}" dimuat sebagai sumber.`);
      };
      reader.readAsDataURL(file);
    },
    [showToast]
  );

  const handleRefreshPreview = useCallback(() => {
    if (!activeWindow) {
      showToast("Pilih jendela sumber terlebih dahulu.", true);
      return;
    }
    if (sourceWidth > 0 && sourceHeight > 0) {
      setCrop((prev) => clampCrop(prev, sourceWidth, sourceHeight));
    }
    showToast("Preview diperbarui.");
  }, [activeWindow, sourceWidth, sourceHeight, showToast]);

  // Optional 2-second auto-refresh timer matching original app.js
  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      if (sourceWidth > 0 && sourceHeight > 0) {
        setCrop((prev) => clampCrop(prev, sourceWidth, sourceHeight));
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [autoRefresh, sourceWidth, sourceHeight]);

  const handleToggleProjector = useCallback(() => {
    if (projectorLive) {
      setProjectorLive(false);
      setBlackout(false);
      setFrozen(false);
      showToast("Proyektor dihentikan.");
    } else {
      if (!activeWindow) {
        showToast("Pilih jendela Zoom terlebih dahulu.", true);
        return;
      }
      if (!selectedMonitorId) {
        showToast("Monitor proyektor belum dipilih.", true);
        return;
      }
      setProjectorLive(true);
      showToast("Tampilan crop sedang tayang di proyektor!");
    }
  }, [projectorLive, activeWindow, selectedMonitorId, showToast]);

  const handleToggleFloatingCrop = useCallback(() => {
    if (!activeWindow) {
      showToast("Pilih jendela sumber terlebih dahulu.", true);
      return;
    }
    setFloatingCropActive((prev) => {
      const next = !prev;
      showToast(
        next
          ? "Crop Floating aktif di atas jendela sumber! Di aplikasi .exe Windows, bingkai ini melayang langsung di atas Zoom."
          : "Crop Floating ditutup."
      );
      return next;
    });
  }, [activeWindow, showToast]);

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

  const handleResetCrop = useCallback(() => {
    if (!sourceWidth || !sourceHeight) return;
    setCrop({ x: 0, y: 0, width: sourceWidth, height: sourceHeight });
  }, [sourceWidth, sourceHeight]);

  const handleZoomPreset = useCallback(() => {
    if (!sourceWidth || !sourceHeight) return;
    setCrop(computeZoomBarTrim(sourceWidth, sourceHeight, clientAreaOnly));
    showToast("Toolbar Zoom dipotong. Sesuaikan tepi merah bila perlu.");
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

  // Keyboard shortcuts matching original app.js (Ctrl+P, Ctrl+B, Ctrl+F, Ctrl+R, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isField =
        target?.tagName === "INPUT" || target?.tagName === "SELECT";

      if (e.key === "Escape" && projectorLive) {
        setProjectorLive(false);
        setBlackout(false);
        setFrozen(false);
        showToast("Proyektor dihentikan.");
        return;
      }

      if (isField || !e.ctrlKey) return;
      const key = e.key.toLowerCase();
      if (key === "p") {
        e.preventDefault();
        handleToggleProjector();
      } else if (key === "g") {
        e.preventDefault();
        handleToggleFloatingCrop();
      } else if (key === "b") {
        e.preventDefault();
        handleToggleBlackout();
      } else if (key === "f") {
        e.preventDefault();
        handleToggleFreeze();
      } else if (key === "r") {
        e.preventDefault();
        handleRefreshPreview();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    projectorLive,
    handleToggleProjector,
    handleToggleFloatingCrop,
    handleToggleBlackout,
    handleToggleFreeze,
    handleRefreshPreview,
    showToast,
  ]);

  return (
    <div className="w-full h-full flex flex-col bg-bg text-text overflow-hidden">
      <TopBar
        projectorLive={projectorLive}
        floatingCropActive={floatingCropActive}
        blackout={blackout}
        frozen={frozen}
        onToggleFloatingCrop={handleToggleFloatingCrop}
        onToggleBlackout={handleToggleBlackout}
        onToggleFreeze={handleToggleFreeze}
        onToggleProjector={handleToggleProjector}
      />

      <main className="flex-1 min-h-0 grid grid-cols-[308px_1fr]">
        <Sidebar
          monitors={monitors}
          selectedMonitorId={selectedMonitorId}
          onRefreshMonitors={() => {
            refreshMonitors(false, false);
            showToast("Daftar monitor diperbarui.");
          }}
          onActivateExtend={handleActivateExtend}
          onSelectMonitor={setSelectedMonitorId}
          windows={windows}
          selectedWindowId={selectedWindowId}
          onRefreshWindows={handleRefreshWindows}
          onSelectWindow={setSelectedWindowId}
          onCaptureScreen={handleCaptureScreen}
          onUploadImage={handleUploadImage}
          floatingCropActive={floatingCropActive}
          onToggleFloatingCrop={handleToggleFloatingCrop}
          clientAreaOnly={clientAreaOnly}
          onToggleClientArea={setClientAreaOnly}
          onRefreshPreview={handleRefreshPreview}
          autoRefresh={autoRefresh}
          onToggleAutoRefresh={setAutoRefresh}
          scaleMode={scaleMode}
          onChangeScaleMode={setScaleMode}
          opacityPct={opacityPct}
          onChangeOpacityPct={setOpacityPct}
          clickThrough={clickThrough}
          onToggleClickThrough={setClickThrough}
          presets={presets}
          onSavePreset={handleSavePreset}
          onLoadPreset={handleLoadPreset}
          onDeletePreset={handleDeletePreset}
          isLiveCaptureActive={Boolean(liveStream)}
        />

        <CropStage
          previewUrl={activePreviewUrl}
          liveStream={activeStream}
          sourceTitle={activeWindow?.title ?? "Jendela Sumber"}
          sourceWidth={sourceWidth}
          sourceHeight={sourceHeight}
          crop={crop}
          scaleMode={scaleMode}
          clientAreaOnly={clientAreaOnly}
          floatingCropActive={floatingCropActive}
          projectorLive={projectorLive}
          frozen={frozen}
          blackout={blackout}
          onChangeCrop={setCrop}
          onChangeScaleMode={setScaleMode}
          onZoomPreset={handleZoomPreset}
          onResetCrop={handleResetCrop}
          onToggleFloatingCrop={handleToggleFloatingCrop}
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
      </main>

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

  return <OperatorPanel />;
}
