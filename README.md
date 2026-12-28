# gendev Crop Proyektor

Aplikasi operator untuk memotong (*crop*) kotak video **Zoom** (atau jendela Windows lainnya) dan menampilkannya murni di **Proyektor (`Win + P` Extend)** tanpa tombol, judul atas, bingkai, maupun taskbar Windows.

Dilengkapi fitur **Crop Floating** yang melayang langsung tepat di atas jendela sumber (Zoom), sehingga operator dapat langsung mengatur area crop, membekukan layar (*Freeze*), atau mengaktifkan layar hitam (*Blackout*) langsung dari atas jendela Zoom tanpa harus kembali ke panel utama.

## Fitur Utama
- **Crop Floating di Atas Jendela Sumber (`Ctrl + G`)**: bingkai crop merah melayang transparan mengikuti posisi & ukuran jendela Zoom secara otomatis. Area tengahnya bisa dikunci agar klik tembus langsung ke Zoom.
- **Satu Klik `Win + P` Extend**: tombol **Aktifkan Extend (Win + P)** menjalankan `DisplaySwitch.exe /extend` di versi Windows dan mendeteksi monitor proyektor otomatis.
- **Crop Interaktif Drag & Resize**: tarik kotak merah & 8 pegangan sudut/sisi di atas preview atau langsung di atas jendela Zoom, lengkap dengan input presisi **X / Y / Lebar / Tinggi**.
- **Tombol Cepat `Potong Bar Zoom`**: otomatis membuang bar judul atas & toolbar bawah Zoom.
- **Output Proyektor Borderless & Always on Top**: murni gambar crop tanpa bingkai (akselerasi **Windows DWM Thumbnail API** di versi `.exe`).
- **Mode Skala**: `Fit` (proporsional), `Fill` (penuhi layar tanpa gepeng), `Stretch`.
- **Blackout (`Ctrl + B`) & Freeze (`Ctrl + F`)**: layar hitam sementara atau bekukan gambar saat operator mengatur Zoom.
- **Tembus Klik (`Click-through`)**: mouse operator tidak akan mengganggu tampilan proyektor.
- **Preset Crop Tersimpan**: simpan pengaturan seperti *Logo Gereja*, *Pembicara*, *Share Screen* (`localStorage`).

## Cara Download File `.exe` dari GitHub Releases
1. Push repository ini ke GitHub (klik tombol **GitHub** di chat AI Studio).
2. Buka repository di GitHub → masuk ke tab **Actions** dan tunggu workflow **`Build gendev Crop Proyektor (Windows)`** selesai (tanda centang hijau).
3. Buka menu **Releases** di sisi kanan halaman repository GitHub Anda.
4. Di rilis terbaru (**`gendev Crop Proyektor — Latest Build`** atau tag versi `v*`), langsung unduh:
   - **`gendev-Crop-Proyektor-Portable.exe`** (langsung jalan tanpa install)
   - File installer **`.exe` (NSIS)** atau **`.msi`**.

## Pintasan Keyboard Operator
- `Ctrl + P` — Tampilkan / Hentikan proyektor
- `Ctrl + G` — Aktifkan / Tutup Crop Floating di atas jendela sumber
- `Ctrl + B` — Layar hitam (*Blackout*)
- `Ctrl + F` — Bekukan frame (*Freeze*)
- `Ctrl + R` — Segarkan preview

## Pengembangan Web Preview
```bash
npm install
npm run dev
```

*(Versi desktop Windows Tauri v2 berada di folder `zoom-crop-projector/` dan otomatis dibangun & dirilis ke GitHub Releases oleh `.github/workflows/build-windows.yml`.)*
