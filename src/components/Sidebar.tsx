import React, { useRef, useState } from "react";
import { RotateCw, Upload, MonitorUp, Scan } from "lucide-react";
import {
  CropPreset,
  MonitorInfo,
  ScaleMode,
  SourceWindow,
} from "../types/projector";

interface SidebarProps {
  monitors: MonitorInfo[];
  selectedMonitorId: string;
  onRefreshMonitors: () => void;
  onActivateExtend: () => void;
  onSelectMonitor: (monitorId: string) => void;
  windows: SourceWindow[];
  selectedWindowId: string;
  onRefreshWindows: () => void;
  onSelectWindow: (windowId: string) => void;
  onCaptureScreen: () => void;
  onUploadImage: (file: File) => void;
  floatingCropActive: boolean;
  onToggleFloatingCrop: () => void;
  clientAreaOnly: boolean;
  onToggleClientArea: (checked: boolean) => void;
  onRefreshPreview: () => void;
  autoRefresh: boolean;
  onToggleAutoRefresh: (checked: boolean) => void;
  scaleMode: ScaleMode;
  onChangeScaleMode: (mode: ScaleMode) => void;
  opacityPct: number;
  onChangeOpacityPct: (pct: number) => void;
  clickThrough: boolean;
  onToggleClickThrough: (checked: boolean) => void;
  presets: CropPreset[];
  onSavePreset: (name: string) => boolean;
  onLoadPreset: (preset: CropPreset) => void;
  onDeletePreset: (index: number) => void;
  isLiveCaptureActive: boolean;
}

const SCALE_MODES: { value: ScaleMode; label: string }[] = [
  { value: "fit", label: "Fit" },
  { value: "fill", label: "Fill" },
  { value: "stretch", label: "Stretch" },
];

export const Sidebar: React.FC<SidebarProps> = ({
  monitors,
  selectedMonitorId,
  onRefreshMonitors,
  onActivateExtend,
  onSelectMonitor,
  windows,
  selectedWindowId,
  onRefreshWindows,
  onSelectWindow,
  onCaptureScreen,
  onUploadImage,
  floatingCropActive,
  onToggleFloatingCrop,
  clientAreaOnly,
  onToggleClientArea,
  onRefreshPreview,
  autoRefresh,
  onToggleAutoRefresh,
  scaleMode,
  onChangeScaleMode,
  opacityPct,
  onChangeOpacityPct,
  clickThrough,
  onToggleClickThrough,
  presets,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  isLiveCaptureActive,
}) => {
  const [presetName, setPresetName] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSave = () => {
    if (onSavePreset(presetName)) {
      setPresetName("");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadImage(file);
    }
    e.target.value = "";
  };

  return (
    <aside className="bg-bg border-r border-panel-border overflow-y-auto operator-scroll p-3 flex flex-col gap-2.5 select-none">
      {/* Bagian 1: Layar & Win+P Extend */}
      <section className="bg-panel border border-panel-border rounded-[10px] p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.04em] text-[#cbd5e1]">
            1. Layar &amp; Win + P
          </h2>
          <button
            type="button"
            onClick={onRefreshMonitors}
            title="Segarkan daftar monitor"
            className="w-[26px] h-[26px] inline-flex items-center justify-center rounded-[6px] text-muted hover:bg-[#232833] hover:text-text transition-colors cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onActivateExtend}
          className="w-full py-2 px-3 rounded-[7px] bg-accent hover:bg-accent-hover text-text text-[12px] font-semibold transition-colors cursor-pointer"
        >
          Aktifkan Extend (Win + P)
        </button>

        {monitors.length <= 1 && (
          <div className="bg-[#d97706]/14 border border-[#d97706]/35 text-[#fde68a] text-[11px] leading-[1.4] px-[9px] py-[7px] rounded-[7px]">
            Hanya 1 layar terdeteksi. Hubungkan HDMI proyektor lalu klik{" "}
            <strong className="font-semibold">Aktifkan Extend</strong>.
          </div>
        )}

        <label
          htmlFor="monitorSelect"
          className="text-[11px] text-muted mt-0.5"
        >
          Target Proyektor
        </label>
        <select
          id="monitorSelect"
          value={selectedMonitorId}
          onChange={(e) => onSelectMonitor(e.target.value)}
          className="w-full bg-input-bg text-text border border-panel-border rounded-[7px] px-[9px] py-[7px] text-[12px] outline-none focus:border-primary"
        >
          {monitors.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} — {m.width}×{m.height}
            </option>
          ))}
        </select>
      </section>

      {/* Bagian 2: Jendela Sumber (Zoom) */}
      <section className="bg-panel border border-panel-border rounded-[10px] p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.04em] text-[#cbd5e1]">
            2. Jendela Sumber
          </h2>
          <button
            type="button"
            onClick={onRefreshWindows}
            title="Pindai ulang jendela terbuka"
            className="w-[26px] h-[26px] inline-flex items-center justify-center rounded-[6px] text-muted hover:bg-[#232833] hover:text-text transition-colors cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <select
          id="windowSelect"
          value={selectedWindowId}
          onChange={(e) => onSelectWindow(e.target.value)}
          className="w-full bg-input-bg text-text border border-panel-border rounded-[7px] px-[9px] py-[7px] text-[12px] outline-none focus:border-primary"
        >
          {windows.length === 0 ? (
            <option value="">(Tidak ada jendela terdeteksi)</option>
          ) : (
            windows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.isZoom ? "★ " : ""}
                {w.title} ({w.width}×{w.height})
                {w.isMinimized ? " [Minimized]" : ""}
              </option>
            ))
          )}
        </select>

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={onCaptureScreen}
            title="Tangkap jendela Zoom atau tab browser secara langsung"
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-[6px] px-2.5 rounded-[7px] bg-[#222733] hover:bg-[#2b3140] border border-[#2f3646] text-text text-[11.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <MonitorUp className="w-3.5 h-3.5 shrink-0" />
            <span>{isLiveCaptureActive ? "Ganti Tangkapan" : "Tangkap Layar"}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Muat gambar tangkapan layar lokal"
            className="inline-flex items-center justify-center gap-1 py-[6px] px-2.5 rounded-[7px] bg-[#222733] hover:bg-[#2b3140] border border-[#2f3646] text-text text-[11.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Gambar</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <button
          type="button"
          onClick={onToggleFloatingCrop}
          title="Munculkan bingkai & toolbar crop melayang langsung di atas aplikasi Zoom (Ctrl + G)"
          className={`w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-[7px] border text-[12px] font-semibold transition-colors cursor-pointer ${
            floatingCropActive
              ? "bg-crop hover:bg-[#e03329] border-crop text-white"
              : "bg-crop/14 hover:bg-crop/24 border-crop/45 text-[#fecaca]"
          }`}
        >
          <Scan className="w-3.5 h-3.5 shrink-0" />
          <span>
            {floatingCropActive
              ? "Tutup Crop Floating"
              : "Crop Floating di Sumber"}
          </span>
        </button>

        <label className="flex items-center gap-2 text-[11.5px] text-[#cbd5e1] cursor-pointer">
          <input
            type="checkbox"
            checked={clientAreaOnly}
            onChange={(e) => onToggleClientArea(e.target.checked)}
            className="projector-check"
          />
          <span>Hanya area dalam jendela (abaikan bingkai OS)</span>
        </label>

        <div className="flex gap-1.5 items-center">
          <button
            type="button"
            onClick={onRefreshPreview}
            title="Ctrl + R"
            className="flex-1 py-2 px-3 rounded-[7px] bg-[#222733] hover:bg-[#2b3140] border border-[#2f3646] text-text text-[12px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            Segarkan Preview
          </button>
          <label className="inline-flex items-center gap-[5px] py-[7px] px-2 rounded-[7px] border border-[#2f3646] bg-[#222733] text-[11px] cursor-pointer whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => onToggleAutoRefresh(e.target.checked)}
              className="projector-check"
            />
            <span>Auto 2d</span>
          </label>
        </div>
      </section>

      {/* Bagian 3: Opsi Output Proyektor */}
      <section className="bg-panel border border-panel-border rounded-[10px] p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.04em] text-[#cbd5e1]">
            3. Output Proyektor
          </h2>
        </div>

        <span className="text-[11px] text-muted mt-0.5">Mode Skala</span>
        <div className="grid grid-cols-3 bg-input-bg border border-panel-border rounded-[7px] p-[2px]">
          {SCALE_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => onChangeScaleMode(m.value)}
              className={`py-1.5 px-1 rounded-[5px] text-[11.5px] font-semibold transition-colors cursor-pointer ${
                scaleMode === m.value
                  ? "bg-primary text-white"
                  : "bg-transparent text-muted hover:text-text"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex justify-between items-center text-[11.5px] text-muted mt-0.5">
          <label htmlFor="opacityRange">Opasitas</label>
          <span className="tabular-nums">{opacityPct}%</span>
        </div>
        <input
          id="opacityRange"
          type="range"
          min={10}
          max={100}
          value={opacityPct}
          onChange={(e) => onChangeOpacityPct(Number(e.target.value))}
          className="w-full projector-range cursor-pointer"
        />

        <label className="flex items-center gap-2 text-[11.5px] text-[#cbd5e1] cursor-pointer">
          <input
            type="checkbox"
            checked={clickThrough}
            onChange={(e) => onToggleClickThrough(e.target.checked)}
            className="projector-check"
          />
          <span>Tembus klik (cursor tidak mengganggu proyektor)</span>
        </label>
      </section>

      {/* Bagian 4: Preset Tersimpan */}
      <section className="bg-panel border border-panel-border rounded-[10px] p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.04em] text-[#cbd5e1]">
            4. Preset Crop
          </h2>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSave();
            }}
            placeholder="Nama preset (mis. Logo Gereja)"
            className="flex-1 min-w-0 bg-input-bg text-text border border-panel-border rounded-[7px] px-[9px] py-[7px] text-[12px] outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={handleSave}
            className="px-3 py-[7px] rounded-[7px] bg-[#222733] hover:bg-[#2b3140] border border-[#2f3646] text-text text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Simpan
          </button>
        </div>

        <div className="flex flex-col gap-[5px] max-h-[130px] overflow-y-auto operator-scroll">
          {presets.length === 0 ? (
            <div className="text-[11px] text-muted py-1">
              Belum ada preset tersimpan.
            </div>
          ) : (
            presets.map((p, idx) => (
              <div
                key={`${p.name}-${idx}`}
                className="flex items-center justify-between bg-input-bg border border-panel-border rounded-[6px] px-[7px] py-[5px] gap-1.5"
              >
                <button
                  type="button"
                  onClick={() => onLoadPreset(p)}
                  className="flex-1 min-w-0 text-left text-[11.5px] text-text hover:text-[#60a5fa] truncate cursor-pointer tabular-nums"
                >
                  {p.name} ({Math.round(p.crop.width)}×{Math.round(p.crop.height)})
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePreset(idx)}
                  title="Hapus preset"
                  className="px-1 text-[13px] text-muted hover:text-[#f87171] cursor-pointer shrink-0"
                >
                  ×
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </aside>
  );
};
