import React from "react";
import { Scan } from "lucide-react";

interface TopBarProps {
  projectorLive: boolean;
  floatingCropActive: boolean;
  blackout: boolean;
  frozen: boolean;
  onToggleFloatingCrop: () => void;
  onToggleBlackout: () => void;
  onToggleFreeze: () => void;
  onToggleProjector: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectorLive,
  floatingCropActive,
  blackout,
  frozen,
  onToggleFloatingCrop,
  onToggleBlackout,
  onToggleFreeze,
  onToggleProjector,
}) => {
  let badgeText = "STANDBY";
  let badgeClass = "bg-[#232833] text-muted border border-transparent";

  if (projectorLive) {
    if (blackout) {
      badgeText = "BLACKOUT";
      badgeClass =
        "bg-[#dc2626]/22 text-[#fca5a5] border border-[#f87171]/35";
    } else if (frozen) {
      badgeText = "FREEZE";
      badgeClass =
        "bg-[#d97706]/22 text-[#fcd34d] border border-[#fbbf24]/35";
    } else {
      badgeText = "LIVE DWM";
      badgeClass =
        "bg-[#16a34a]/20 text-[#4ade80] border border-[#4ade80]/35";
    }
  }

  return (
    <header className="h-[58px] shrink-0 px-4 flex items-center justify-between gap-4 bg-topbar border-b border-panel-border select-none">
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className="w-3 h-3 rounded-[3px] shrink-0 brand-dot-glow"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <h1 className="text-[15px] font-bold tracking-[-0.01em] text-text leading-tight whitespace-nowrap">
            gendev Crop Proyektor
          </h1>
          <p className="text-[11px] text-muted leading-tight whitespace-nowrap truncate">
            Crop Floating Sumber &bull; Khusus Proyektor Extend
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span
          className={`text-[11px] font-bold tracking-[0.05em] px-2.5 py-[5px] rounded-full whitespace-nowrap shrink-0 ${badgeClass}`}
        >
          {badgeText}
        </span>

        <button
          type="button"
          onClick={onToggleFloatingCrop}
          title="Tampilkan bingkai crop floating langsung di atas jendela sumber (Ctrl + G)"
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[7px] text-[12px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            floatingCropActive
              ? "bg-crop/20 border-crop text-[#fecaca]"
              : "bg-[#222733] border-[#2f3646] text-text hover:bg-[#2b3140]"
          }`}
        >
          <Scan className="w-3.5 h-3.5 shrink-0" />
          <span>Crop Floating</span>
        </button>

        <button
          type="button"
          onClick={onToggleBlackout}
          title="Pintasan: Ctrl + B"
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[7px] text-[12px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            blackout
              ? "bg-[#dc2626]/28 border-danger text-[#fecaca]"
              : "bg-[#222733] border-[#2f3646] text-text hover:bg-[#2b3140]"
          }`}
        >
          <span
            className="w-[7px] h-[7px] rounded-full bg-current shrink-0"
            aria-hidden="true"
          />
          <span>Layar Hitam</span>
        </button>

        <button
          type="button"
          onClick={onToggleFreeze}
          title="Pintasan: Ctrl + F"
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[7px] text-[12px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            frozen
              ? "bg-[#d97706]/25 border-warn text-[#fde68a]"
              : "bg-[#222733] border-[#2f3646] text-text hover:bg-[#2b3140]"
          }`}
        >
          Bekukan
        </button>

        <button
          type="button"
          onClick={onToggleProjector}
          title="Pintasan: Ctrl + P"
          className={`inline-flex items-center justify-center px-3 py-2 rounded-[7px] text-[12px] font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            projectorLive
              ? "bg-danger hover:bg-[#b91c1c]"
              : "bg-primary hover:bg-primary-hover"
          }`}
        >
          {projectorLive ? "Hentikan Proyektor" : "Tampilkan di Proyektor"}
        </button>
      </div>
    </header>
  );
};
