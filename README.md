# ZoomCrop Projector (React Web App)

Panel operator berbasis React + TypeScript + Vite untuk memotong (*crop*) area video **Zoom** (atau tangkapan layar/jendela browser) dan menampilkannya murni ke **Proyektor** dalam mode layar penuh.

## Fitur Utama
- **Layar & Mode Extend**: mendeteksi monitor via Window Management API browser (bila didukung) dengan opsi target proyektor Extend.
- **Jendela Sumber**: memuat contoh tangkapan layar Zoom bawaan (`public/assets/aistudio/gambar_2988ed4a.png`), mendukung tangkapan jendela/tab langsung (`getDisplayMedia`), serta unggah gambar lokal.
- **Crop Interaktif Drag & Resize**: tarik kotak merah dan 8 pegangan sudut/sisi di atas preview, lengkap dengan input koordinat presisi **X / Y / Lebar / Tinggi**.
- **Tombol Cepat `Potong Bar Zoom` & `Reset Full`**: otomatis memotong bilah judul atas dan toolbar bawah Zoom.
- **Output Proyektor Live**: mode skala `Fit`, `Fill`, dan `Stretch`, kontrol opasitas (`10%–100%`), `Layar Hitam` (`Ctrl+B`), `Bekukan` (`Ctrl+F`), `Tembus Klik`, tampilan layar penuh, dan tautan tab output kedua (`#projector` disinkronkan via `BroadcastChannel`).
- **Preset Crop Tersimpan**: disimpan secara lokal di `localStorage` (`zoomcrop_presets_v1`).

## Pintasan Keyboard Operator
- `Ctrl + P` — Tampilkan / Hentikan proyektor (`Esc` untuk menutup)
- `Ctrl + B` — Layar hitam (*Blackout*)
- `Ctrl + F` — Bekukan frame (*Freeze*)
- `Ctrl + R` — Segarkan preview

## Pengembangan
```bash
npm install
npm run dev
```

*(Catatan: Untuk versi desktop Windows berbasis DWM Thumbnail API & `DisplaySwitch.exe /extend` asli, folder `zoom-crop-projector/` dan workflow `.github/workflows/build-windows.yml` tetap dipertahankan.)*
