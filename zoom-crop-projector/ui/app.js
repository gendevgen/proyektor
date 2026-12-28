const invoke = window.__TAURI__.core.invoke;

const state = {
  monitors: [],
  windows: [],
  selectedMonitorId: "",
  selectedHwnd: null,
  sourceWidth: 0,
  sourceHeight: 0,
  crop: { x: 0, y: 0, width: 1280, height: 720 },
  scaleMode: "fit",
  opacity: 255,
  blackout: false,
  frozen: false,
  clickThrough: true,
  clientAreaOnly: false,
  projectorLive: false,
  floatingCropActive: false,
  autoRefreshTimer: null,
  liveUpdateTimer: null,
};

const PRESETS_KEY = "gendev_crop_presets_v1";
const LEGACY_PRESETS_KEY = "zoomcrop_presets_v1";

// DOM references
const el = {
  liveBadge: document.getElementById("liveBadge"),
  btnFloatingCrop: document.getElementById("btnFloatingCrop"),
  btnFloatingCropSide: document.getElementById("btnFloatingCropSide"),
  btnBlackout: document.getElementById("btnBlackout"),
  btnFreeze: document.getElementById("btnFreeze"),
  btnToggleProjector: document.getElementById("btnToggleProjector"),
  btnRefreshMonitors: document.getElementById("btnRefreshMonitors"),
  btnExtend: document.getElementById("btnExtend"),
  monitorWarning: document.getElementById("monitorWarning"),
  monitorSelect: document.getElementById("monitorSelect"),
  btnRefreshWindows: document.getElementById("btnRefreshWindows"),
  windowSelect: document.getElementById("windowSelect"),
  chkClientArea: document.getElementById("chkClientArea"),
  btnRefreshPreview: document.getElementById("btnRefreshPreview"),
  chkAutoRefresh: document.getElementById("chkAutoRefresh"),
  scaleModeGroup: document.getElementById("scaleModeGroup"),
  opacityRange: document.getElementById("opacityRange"),
  opacityValue: document.getElementById("opacityValue"),
  chkClickThrough: document.getElementById("chkClickThrough"),
  presetName: document.getElementById("presetName"),
  btnSavePreset: document.getElementById("btnSavePreset"),
  presetList: document.getElementById("presetList"),
  sourceDimText: document.getElementById("sourceDimText"),
  cropDimText: document.getElementById("cropDimText"),
  btnZoomPreset: document.getElementById("btnZoomPreset"),
  btnResetCrop: document.getElementById("btnResetCrop"),
  stageWrap: document.getElementById("stageWrap"),
  stageEmpty: document.getElementById("stageEmpty"),
  previewContainer: document.getElementById("previewContainer"),
  previewImg: document.getElementById("previewImg"),
  dimTop: document.getElementById("dimTop"),
  dimBottom: document.getElementById("dimBottom"),
  dimLeft: document.getElementById("dimLeft"),
  dimRight: document.getElementById("dimRight"),
  cropBox: document.getElementById("cropBox"),
  cropBoxLabel: document.getElementById("cropBoxLabel"),
  inX: document.getElementById("inX"),
  inY: document.getElementById("inY"),
  inW: document.getElementById("inW"),
  inH: document.getElementById("inH"),
  toast: document.getElementById("toast"),
};

let toastTimer = null;
function showToast(msg, isError = false) {
  el.toast.textContent = msg;
  el.toast.classList.toggle("error", isError);
  el.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 3200);
}

function buildConfig() {
  return {
    source_hwnd: state.selectedHwnd,
    monitor_id: state.selectedMonitorId,
    crop: {
      x: Math.round(state.crop.x),
      y: Math.round(state.crop.y),
      width: Math.round(state.crop.width),
      height: Math.round(state.crop.height),
    },
    scale_mode: state.scaleMode,
    opacity: state.opacity,
    blackout: state.blackout,
    frozen: state.frozen,
    click_through: state.clickThrough,
    client_area_only: state.clientAreaOnly,
  };
}

function updateStatusUI() {
  if (!state.projectorLive) {
    el.liveBadge.textContent = "STANDBY";
    el.liveBadge.className = "status-badge offline";
    el.btnToggleProjector.textContent = "Tampilkan di Proyektor";
    el.btnToggleProjector.classList.remove("active");
  } else if (state.blackout) {
    el.liveBadge.textContent = "BLACKOUT";
    el.liveBadge.className = "status-badge blackout";
    el.btnToggleProjector.textContent = "Hentikan Proyektor";
    el.btnToggleProjector.classList.add("active");
  } else if (state.frozen) {
    el.liveBadge.textContent = "FREEZE";
    el.liveBadge.className = "status-badge frozen";
    el.btnToggleProjector.textContent = "Hentikan Proyektor";
    el.btnToggleProjector.classList.add("active");
  } else {
    el.liveBadge.textContent = "LIVE DWM";
    el.liveBadge.className = "status-badge live";
    el.btnToggleProjector.textContent = "Hentikan Proyektor";
    el.btnToggleProjector.classList.add("active");
  }

  el.btnBlackout.classList.toggle("active-danger", state.blackout);
  el.btnFreeze.classList.toggle("active-warn", state.frozen);
  el.btnFloatingCrop.classList.toggle("active-danger", state.floatingCropActive);
  el.btnFloatingCropSide.classList.toggle("active-danger", state.floatingCropActive);
  el.btnFloatingCropSide.textContent = state.floatingCropActive
    ? "Tutup Crop Floating"
    : "Crop Floating di Sumber";
}

// Monitor Management & Win+P Extend
async function refreshMonitors(autoSelectSecondary = false) {
  try {
    const monitors = await invoke("get_monitors");
    state.monitors = monitors;
    el.monitorSelect.innerHTML = "";

    monitors.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = `${m.name} — ${m.width}×${m.height}`;
      el.monitorSelect.appendChild(opt);
    });

    const stillExists = monitors.some((m) => m.id === state.selectedMonitorId);
    if (autoSelectSecondary || !stillExists) {
      const external = monitors.find((m) => !m.is_primary);
      state.selectedMonitorId = external ? external.id : (monitors[0]?.id || "");
    }
    el.monitorSelect.value = state.selectedMonitorId;
    el.monitorWarning.classList.toggle("hidden", monitors.length > 1);
  } catch (err) {
    showToast(String(err), true);
  }
}

async function activateExtend() {
  try {
    await invoke("set_display_mode", { mode: "extend" });
    showToast("Mengaktifkan mode Win + P Extend...");
    setTimeout(() => refreshMonitors(true), 1500);
    setTimeout(() => refreshMonitors(true), 3200);
  } catch (err) {
    showToast(String(err), true);
  }
}

// Source Window Management
async function refreshWindows() {
  try {
    const wins = await invoke("get_windows");
    state.windows = wins;
    el.windowSelect.innerHTML = "";

    if (wins.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "(Tidak ada jendela terdeteksi)";
      el.windowSelect.appendChild(opt);
      state.selectedHwnd = null;
      return;
    }

    wins.forEach((w) => {
      const opt = document.createElement("option");
      opt.value = String(w.hwnd);
      const prefix = w.is_zoom ? "★ " : "";
      const minTag = w.is_minimized ? " [Minimized]" : "";
      opt.textContent = `${prefix}${w.title} (${w.width}×${w.height})${minTag}`;
      el.windowSelect.appendChild(opt);
    });

    const exists = wins.some((w) => w.hwnd === state.selectedHwnd);
    if (!exists) {
      const zoomWin = wins.find((w) => w.is_zoom && !w.is_minimized);
      state.selectedHwnd = zoomWin ? zoomWin.hwnd : wins[0].hwnd;
    }
    el.windowSelect.value = String(state.selectedHwnd);
    await refreshPreview();
  } catch (err) {
    showToast(String(err), true);
  }
}

async function refreshPreview() {
  if (!state.selectedHwnd) return;
  try {
    const snap = await invoke("capture_preview", {
      hwnd: state.selectedHwnd,
      clientAreaOnly: state.clientAreaOnly,
    });

    const firstLoadForSize =
      state.sourceWidth !== snap.width || state.sourceHeight !== snap.height;

    state.sourceWidth = snap.width;
    state.sourceHeight = snap.height;
    el.sourceDimText.textContent = `Sumber: ${snap.width} × ${snap.height} px`;

    el.previewImg.src = snap.data_url;
    el.stageEmpty.classList.add("hidden");
    el.previewContainer.classList.remove("hidden");

    if (firstLoadForSize) {
      state.crop = { x: 0, y: 0, width: snap.width, height: snap.height };
    } else {
      clampCrop();
    }

    requestAnimationFrame(() => {
      fitPreviewImage();
      renderCropOverlay();
    });
  } catch (err) {
    showToast(String(err), true);
  }
}

function fitPreviewImage() {
  if (!state.sourceWidth || !state.sourceHeight) return;
  const wrapRect = el.stageWrap.getBoundingClientRect();
  const availW = Math.max(200, wrapRect.width - 36);
  const availH = Math.max(160, wrapRect.height - 36);
  const scale = Math.min(availW / state.sourceWidth, availH / state.sourceHeight, 1);
  const dispW = Math.round(state.sourceWidth * scale);
  const dispH = Math.round(state.sourceHeight * scale);
  el.previewImg.style.width = `${dispW}px`;
  el.previewImg.style.height = `${dispH}px`;
}

function clampCrop() {
  if (!state.sourceWidth || !state.sourceHeight) return;
  const minSize = 16;
  let { x, y, width, height } = state.crop;
  width = Math.max(minSize, Math.min(width, state.sourceWidth));
  height = Math.max(minSize, Math.min(height, state.sourceHeight));
  x = Math.max(0, Math.min(x, state.sourceWidth - width));
  y = Math.max(0, Math.min(y, state.sourceHeight - height));
  state.crop = { x, y, width, height };
}

function renderCropOverlay() {
  if (!state.sourceWidth || !state.sourceHeight) return;
  const dispW = el.previewImg.clientWidth;
  const dispH = el.previewImg.clientHeight;
  if (!dispW || !dispH) return;

  const sx = dispW / state.sourceWidth;
  const sy = dispH / state.sourceHeight;

  const left = Math.round(state.crop.x * sx);
  const top = Math.round(state.crop.y * sy);
  const width = Math.max(1, Math.round(state.crop.width * sx));
  const height = Math.max(1, Math.round(state.crop.height * sy));

  el.cropBox.style.left = `${left}px`;
  el.cropBox.style.top = `${top}px`;
  el.cropBox.style.width = `${width}px`;
  el.cropBox.style.height = `${height}px`;

  // Dim outside area
  el.dimTop.style.cssText = `left:0;top:0;width:${dispW}px;height:${top}px;`;
  el.dimBottom.style.cssText = `left:0;top:${top + height}px;width:${dispW}px;height:${Math.max(0, dispH - (top + height))}px;`;
  el.dimLeft.style.cssText = `left:0;top:${top}px;width:${left}px;height:${height}px;`;
  el.dimRight.style.cssText = `left:${left + width}px;top:${top}px;width:${Math.max(0, dispW - (left + width))}px;height:${height}px;`;

  const wRound = Math.round(state.crop.width);
  const hRound = Math.round(state.crop.height);
  el.cropBoxLabel.textContent = `${wRound} × ${hRound}`;
  el.cropDimText.textContent = `Crop: ${wRound} × ${hRound} px`;

  el.inX.value = Math.round(state.crop.x);
  el.inY.value = Math.round(state.crop.y);
  el.inW.value = wRound;
  el.inH.value = hRound;
}

// Drag & Resize Crop Box
let dragState = null;

el.cropBox.addEventListener("pointerdown", (e) => {
  if (!state.sourceWidth) return;
  const dir = e.target.dataset?.dir || "move";
  dragState = {
    dir,
    startX: e.clientX,
    startY: e.clientY,
    origCrop: { ...state.crop },
  };
  el.cropBox.setPointerCapture(e.pointerId);
  e.preventDefault();
});

el.cropBox.addEventListener("pointermove", (e) => {
  if (!dragState) return;
  const dispW = el.previewImg.clientWidth || 1;
  const dispH = el.previewImg.clientHeight || 1;
  const dx = ((e.clientX - dragState.startX) / dispW) * state.sourceWidth;
  const dy = ((e.clientY - dragState.startY) / dispH) * state.sourceHeight;
  const o = dragState.origCrop;
  let { x, y, width, height } = o;

  if (dragState.dir === "move") {
    x = o.x + dx;
    y = o.y + dy;
  } else {
    if (dragState.dir.includes("e")) width = o.width + dx;
    if (dragState.dir.includes("s")) height = o.height + dy;
    if (dragState.dir.includes("w")) {
      const maxX = o.x + o.width - 16;
      x = Math.min(maxX, Math.max(0, o.x + dx));
      width = o.x + o.width - x;
    }
    if (dragState.dir.includes("n")) {
      const maxY = o.y + o.height - 16;
      y = Math.min(maxY, Math.max(0, o.y + dy));
      height = o.y + o.height - y;
    }
  }

  state.crop = { x, y, width, height };
  clampCrop();
  renderCropOverlay();
  scheduleLiveUpdate();
});

el.cropBox.addEventListener("pointerup", () => {
  dragState = null;
});

function scheduleLiveUpdate() {
  if (!state.projectorLive) return;
  clearTimeout(state.liveUpdateTimer);
  state.liveUpdateTimer = setTimeout(async () => {
    try {
      await invoke("update_live_crop", { config: buildConfig() });
    } catch (err) {
      showToast(String(err), true);
    }
  }, 35);
}

async function applyFullProjectorUpdate() {
  if (!state.selectedHwnd) {
    showToast("Pilih jendela Zoom terlebih dahulu.", true);
    return;
  }
  try {
    await invoke("start_or_update_projector", { config: buildConfig() });
    state.projectorLive = true;
    updateStatusUI();
  } catch (err) {
    showToast(String(err), true);
  }
}

async function toggleProjector() {
  if (state.projectorLive) {
    try {
      await invoke("stop_projector");
      state.projectorLive = false;
      state.blackout = false;
      state.frozen = false;
      updateStatusUI();
      showToast("Proyektor dihentikan.");
    } catch (err) {
      showToast(String(err), true);
    }
  } else {
    if (!state.selectedMonitorId) {
      showToast("Monitor proyektor belum dipilih.", true);
      return;
    }
    await applyFullProjectorUpdate();
    showToast("Tampilan crop sedang tayang di proyektor!");
  }
}

async function toggleBlackout() {
  state.blackout = !state.blackout;
  updateStatusUI();
  if (state.projectorLive) {
    await applyFullProjectorUpdate();
  }
}

async function toggleFreeze() {
  state.frozen = !state.frozen;
  if (state.frozen) state.blackout = false;
  updateStatusUI();
  if (state.projectorLive) {
    await applyFullProjectorUpdate();
  }
}

async function toggleFloatingCrop() {
  if (state.floatingCropActive) {
    try {
      await invoke("hide_floating_crop");
      state.floatingCropActive = false;
      updateStatusUI();
      showToast("Crop Floating ditutup.");
    } catch (err) {
      showToast(String(err), true);
    }
    return;
  }
  if (!state.selectedHwnd) {
    showToast("Pilih jendela Zoom terlebih dahulu.", true);
    return;
  }
  try {
    await invoke("show_floating_crop", { config: buildConfig() });
    state.floatingCropActive = true;
    updateStatusUI();
    showToast("Crop Floating muncul langsung di atas jendela Zoom!");
  } catch (err) {
    showToast(String(err), true);
  }
}

// Presets (localStorage)
function loadPresets() {
  try {
    return JSON.parse(
      localStorage.getItem(PRESETS_KEY) ||
        localStorage.getItem(LEGACY_PRESETS_KEY) ||
        "[]"
    );
  } catch {
    return [];
  }
}

function savePresets(list) {
  localStorage.setItem(PRESETS_KEY, JSON.stringify(list));
}

function renderPresets() {
  const list = loadPresets();
  el.presetList.innerHTML = "";
  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.style.cssText = "font-size:11px;color:#8b95a7;padding:4px 0;";
    empty.textContent = "Belum ada preset tersimpan.";
    el.presetList.appendChild(empty);
    return;
  }

  list.forEach((p, idx) => {
    const row = document.createElement("div");
    row.className = "preset-item";

    const btnLoad = document.createElement("button");
    btnLoad.className = "load";
    btnLoad.textContent = `${p.name} (${p.crop.width}×${p.crop.height})`;
    btnLoad.addEventListener("click", () => {
      state.crop = { ...p.crop };
      state.scaleMode = p.scaleMode || "fit";
      syncScaleButtons();
      clampCrop();
      renderCropOverlay();
      scheduleLiveUpdate();
      showToast(`Preset "${p.name}" diterapkan.`);
    });

    const btnDel = document.createElement("button");
    btnDel.className = "del";
    btnDel.textContent = "×";
    btnDel.title = "Hapus preset";
    btnDel.addEventListener("click", () => {
      const next = loadPresets().filter((_, i) => i !== idx);
      savePresets(next);
      renderPresets();
    });

    row.appendChild(btnLoad);
    row.appendChild(btnDel);
    el.presetList.appendChild(row);
  });
}

function syncScaleButtons() {
  el.scaleModeGroup.querySelectorAll(".seg").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === state.scaleMode);
  });
}

// Event Bindings
el.btnRefreshMonitors.addEventListener("click", () => refreshMonitors(false));
el.btnExtend.addEventListener("click", activateExtend);
el.monitorSelect.addEventListener("change", async (e) => {
  state.selectedMonitorId = e.target.value;
  if (state.projectorLive) await applyFullProjectorUpdate();
});

el.btnRefreshWindows.addEventListener("click", refreshWindows);
el.windowSelect.addEventListener("change", async (e) => {
  state.selectedHwnd = Number(e.target.value) || null;
  await refreshPreview();
  if (state.projectorLive) await applyFullProjectorUpdate();
  if (state.floatingCropActive && state.selectedHwnd) {
    try {
      await invoke("show_floating_crop", { config: buildConfig() });
    } catch {}
  }
});

el.chkClientArea.addEventListener("change", async (e) => {
  state.clientAreaOnly = e.target.checked;
  await refreshPreview();
  if (state.projectorLive) await applyFullProjectorUpdate();
  if (state.floatingCropActive && state.selectedHwnd) {
    try {
      await invoke("show_floating_crop", { config: buildConfig() });
    } catch {}
  }
});

el.btnRefreshPreview.addEventListener("click", refreshPreview);
el.chkAutoRefresh.addEventListener("change", (e) => {
  clearInterval(state.autoRefreshTimer);
  if (e.target.checked) {
    state.autoRefreshTimer = setInterval(refreshPreview, 2000);
  }
});

el.scaleModeGroup.addEventListener("click", (e) => {
  const mode = e.target.dataset?.mode;
  if (!mode) return;
  state.scaleMode = mode;
  syncScaleButtons();
  scheduleLiveUpdate();
});

el.opacityRange.addEventListener("input", (e) => {
  const pct = Number(e.target.value);
  el.opacityValue.textContent = `${pct}%`;
  state.opacity = Math.round((pct / 100) * 255);
  scheduleLiveUpdate();
});

el.chkClickThrough.addEventListener("change", (e) => {
  state.clickThrough = e.target.checked;
  scheduleLiveUpdate();
});

el.btnFloatingCrop.addEventListener("click", toggleFloatingCrop);
el.btnFloatingCropSide.addEventListener("click", toggleFloatingCrop);
el.btnToggleProjector.addEventListener("click", toggleProjector);
el.btnBlackout.addEventListener("click", toggleBlackout);
el.btnFreeze.addEventListener("click", toggleFreeze);

el.btnResetCrop.addEventListener("click", () => {
  if (!state.sourceWidth) return;
  state.crop = { x: 0, y: 0, width: state.sourceWidth, height: state.sourceHeight };
  renderCropOverlay();
  scheduleLiveUpdate();
});

el.btnZoomPreset.addEventListener("click", () => {
  if (!state.sourceWidth || !state.sourceHeight) return;
  // Default smart trim for Zoom Workplace window (removes top title bar, bottom toolbar & name tag edge)
  const trimTop = state.clientAreaOnly ? 44 : 52;
  const trimBottom = state.clientAreaOnly ? 74 : 84;
  const trimSide = state.clientAreaOnly ? 6 : 12;
  state.crop = {
    x: trimSide,
    y: trimTop,
    width: Math.max(64, state.sourceWidth - trimSide * 2),
    height: Math.max(64, state.sourceHeight - trimTop - trimBottom),
  };
  clampCrop();
  renderCropOverlay();
  scheduleLiveUpdate();
  showToast("Toolbar Zoom dipotong. Sesuaikan tepi merah bila perlu.");
});

[el.inX, el.inY, el.inW, el.inH].forEach((input) => {
  input.addEventListener("change", () => {
    state.crop = {
      x: Number(el.inX.value) || 0,
      y: Number(el.inY.value) || 0,
      width: Number(el.inW.value) || 100,
      height: Number(el.inH.value) || 100,
    };
    clampCrop();
    renderCropOverlay();
    scheduleLiveUpdate();
  });
});

el.btnSavePreset.addEventListener("click", () => {
  const name = el.presetName.value.trim();
  if (!name) {
    showToast("Isi nama preset terlebih dahulu.", true);
    return;
  }
  const list = loadPresets();
  list.push({
    name,
    scaleMode: state.scaleMode,
    crop: {
      x: Math.round(state.crop.x),
      y: Math.round(state.crop.y),
      width: Math.round(state.crop.width),
      height: Math.round(state.crop.height),
    },
  });
  savePresets(list);
  el.presetName.value = "";
  renderPresets();
  showToast(`Preset "${name}" disimpan.`);
});

// Keyboard shortcuts
window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
  if (!e.ctrlKey) return;
  const key = e.key.toLowerCase();
  if (key === "p") {
    e.preventDefault();
    toggleProjector();
  } else if (key === "g") {
    e.preventDefault();
    toggleFloatingCrop();
  } else if (key === "b") {
    e.preventDefault();
    toggleBlackout();
  } else if (key === "f") {
    e.preventDefault();
    toggleFreeze();
  } else if (key === "r") {
    e.preventDefault();
    refreshPreview();
  }
});

window.addEventListener("resize", () => {
  fitPreviewImage();
  renderCropOverlay();
});

// Sync events from Floating Crop Overlay window
if (window.__TAURI__?.event?.listen) {
  window.__TAURI__.event.listen("crop-changed-from-overlay", (event) => {
    const c = event.payload;
    if (!c) return;
    state.crop = { x: c.x, y: c.y, width: c.width, height: c.height };
    clampCrop();
    renderCropOverlay();
  });

  window.__TAURI__.event.listen("overlay-closed", () => {
    state.floatingCropActive = false;
    updateStatusUI();
  });

  window.__TAURI__.event.listen("overlay-action", async (event) => {
    const action = event.payload;
    if (action === "toggle_projector") await toggleProjector();
    else if (action === "toggle_blackout") await toggleBlackout();
    else if (action === "toggle_freeze") await toggleFreeze();
    else if (typeof action === "string" && action.startsWith("scale:")) {
      const mode = action.slice(6);
      if (mode === "fit" || mode === "fill" || mode === "stretch") {
        state.scaleMode = mode;
        syncScaleButtons();
        scheduleLiveUpdate();
      }
    } else if (typeof action === "string" && action.startsWith("save_preset:")) {
      try {
        const item = JSON.parse(action.slice(12));
        if (item && item.name && item.crop) {
          const list = loadPresets();
          list.push(item);
          savePresets(list);
          renderPresets();
          showToast(`Preset "${item.name}" disimpan dari Floating.`);
        }
      } catch {}
    } else if (typeof action === "string" && action.startsWith("delete_preset:")) {
      const idx = Number(action.slice(14));
      if (Number.isInteger(idx) && idx >= 0) {
        const next = loadPresets().filter((_, i) => i !== idx);
        savePresets(next);
        renderPresets();
      }
    } else if (typeof action === "string" && action.startsWith("load_preset:")) {
      const idx = Number(action.slice(12));
      const p = loadPresets()[idx];
      if (p) {
        state.crop = { ...p.crop };
        state.scaleMode = p.scaleMode || "fit";
        syncScaleButtons();
        clampCrop();
        renderCropOverlay();
        scheduleLiveUpdate();
        showToast(`Preset "${p.name}" diterapkan.`);
      }
    }
  });

  window.__TAURI__.event.listen("projector-closed-from-output", () => {
    state.projectorLive = false;
    state.blackout = false;
    state.frozen = false;
    updateStatusUI();
    showToast("Layar proyektor ditutup.");
  });

  window.__TAURI__.event.listen("projector-disconnected", (event) => {
    if (event.payload) {
      showToast("Proyektor tidak terdeteksi — tombol Tutup aktif di layar proyektor.", true);
    } else {
      showToast("Proyektor terhubung kembali.");
    }
  });
}

// Initial Boot
(async function init() {
  renderPresets();
  updateStatusUI();
  await refreshMonitors(true);
  await refreshWindows();
})();
