# ZoomCrop Projector (Tauri v2 — Windows)

Software super ringan untuk memotong (*crop*) kotak video **Zoom** (atau jendela Windows lainnya) dan menampilkannya murni di **Proyektor (`Win + P` Extend)** tanpa tombol, judul atas, bingkai, maupun taskbar Windows.

Menggunakan **Windows DWM Thumbnail API** langsung (seperti *OnTopReplica* versi modern & canggih) sehingga hemat CPU/RAM dan anti-lag.

## Fitur Utama
- **Satu Klik `Win + P` Extend**: tombol **Aktifkan Extend (Win + P)** langsung menjalankan `DisplaySwitch.exe /extend` dan mendeteksi monitor proyektor otomatis.
- **Crop Interaktif Drag & Resize**: tarik kotak merah langsung di atas preview jendela Zoom, lengkap dengan input presisi **X / Y / Lebar / Tinggi**.
- **Tombol Cepat `Potong Bar Zoom`**: otomatis membuang bar judul atas & toolbar bawah Zoom.
- **Output Proyektor Borderless & Always on Top**: murni gambar crop tanpa bingkai.
- **Mode Skala**: `Fit` (proporsional), `Fill` (penuhi layar tanpa gepeng), `Stretch`.
- **Blackout (`Ctrl+B`) & Freeze (`Ctrl+F`)**: layar hitam sementara atau bekukan gambar saat operator mengatur Zoom.
- **Tembus Klik (`Click-through`)**: mouse operator tidak akan mengganggu tampilan proyektor.
- **Preset Crop Tersimpan**: simpan pengaturan seperti *Logo Gereja*, *Pembicara*, *Share Screen*.

## Cara Mendapatkan File `.exe` via GitHub Actions
1. Push repository ini ke GitHub (klik tombol **GitHub** di chat AI Studio).
2. Buka repository di GitHub → masuk ke tab **Actions**.
3. Workflow **`Build ZoomCrop Projector (Windows)`** akan berjalan otomatis (atau klik **Run workflow** secara manual).
4. Setelah selesai (tanda centang hijau), buka hasil run tersebut → unduh **`ZoomCrop-Projector-Windows`** di bagian **Artifacts**.
5. Ekstrak ZIP lalu jalankan **`ZoomCropProjector-Portable.exe`** (langsung jalan) atau file installer `.exe` / `.msi`.

*(Catatan: Untuk membuat **Release** otomatis, cukup buat tag versi misalnya `v1.0.0` lalu push ke GitHub.)*

## Pintasan Keyboard Operator
- `Ctrl + P` — Tampilkan / Hentikan proyektor
- `Ctrl + B` — Layar hitam (*Blackout*)
- `Ctrl + F` — Bekukan frame (*Freeze*)
- `Ctrl + R` — Segarkan preview
