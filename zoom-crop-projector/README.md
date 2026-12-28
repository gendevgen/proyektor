# gendev Crop Proyektor (Tauri v2 — Windows)

Software super ringan untuk memotong (*crop*) kotak video **Zoom** (atau jendela Windows lainnya) dan menampilkannya murni di **Proyektor (`Win + P` Extend)** tanpa tombol, judul atas, bingkai, maupun taskbar Windows.

Dilengkapi **Crop Floating** yang melayang transparan tepat di atas jendela sumber (Zoom), sehingga operator dapat mencrop, membekukan, mematikan layar sementara, atau menayangkan ke proyektor langsung dari atas Zoom tanpa perlu kembali ke panel utama.

## Fitur Utama
- **Crop Floating di Atas Jendela Sumber (`Ctrl + G`)**: bingkai merah melayang otomatis mengikuti posisi & ukuran jendela Zoom. Mode **Tembus Zoom** membuat klik masuk langsung ke tombol Zoom di belakangnya sementara toolbar mini tetap dapat diklik.
- **Satu Klik `Win + P` Extend**: tombol **Aktifkan Extend (Win + P)** menjalankan `DisplaySwitch.exe /extend` dan mendeteksi monitor proyektor otomatis.
- **Crop Interaktif Drag & Resize**: tarik kotak merah di atas preview atau langsung di atas Zoom, lengkap dengan input presisi **X / Y / Lebar / Tinggi**.
- **Tombol Cepat `Potong Bar Zoom`**: otomatis membuang bar judul atas & toolbar bawah Zoom.
- **Output Proyektor Borderless & Always on Top**: akselerasi **Windows DWM Thumbnail API** langsung (hemat CPU/RAM).
- **Mode Skala**: `Fit` (proporsional), `Fill` (penuhi layar tanpa gepeng), `Stretch`.
- **Blackout (`Ctrl+B`) & Freeze (`Ctrl+F`)** serta **Preset Crop Tersimpan**.

## Cara Download `.exe` di GitHub Releases
1. Push repository ini ke GitHub (klik tombol **GitHub** di chat AI Studio).
2. Buka tab **Actions** → tunggu workflow **`Build gendev Crop Proyektor (Windows)`** selesai hijau.
3. Buka menu **Releases** di repository GitHub Anda → unduh **`gendev-Crop-Proyektor-Portable.exe`** (langsung jalan) atau file installer `.exe` / `.msi`.

## Pintasan Keyboard Operator
- `Ctrl + P` — Tampilkan / Hentikan proyektor
- `Ctrl + G` — Aktifkan / Tutup Crop Floating di atas jendela sumber
- `Ctrl + B` — Layar hitam (*Blackout*)
- `Ctrl + F` — Bekukan frame (*Freeze*)
- `Ctrl + R` — Segarkan preview
