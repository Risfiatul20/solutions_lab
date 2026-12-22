# Halcom Unified Command Suite

Demo pitching interaktif (React + Vite + TypeScript + Tailwind + shadcn/ui). 100% lokal, tanpa backend, offline-capable. Proyek ini merupakan salinan mandiri dari `D:\halcom\tambang` ke folder `shadcn-dashboard-landing-template-main` (template Next.js bawaan tidak dipakai karena tidak menyediakan `vite-version/`; stack Vite dipertahankan). Warna memakai palet shadcn Neutral/Zinc; hijau/amber/merah hanya untuk status keselamatan & operasional.

## Jalankan

```powershell
npm.cmd install
npm.cmd run dev        # http://localhost:5173
npm.cmd run build      # cek TypeScript + bundle ke dist/
npm.cmd run preview    # http://localhost:4173
```

Di PowerShell gunakan `npm.cmd` / `npx.cmd` (bukan `npm` / `npx`).

## Modul

| Modul | Isi |
| --- | --- |
| Central Dashboard | 4 KPI card, bento 4 modul, log aktivitas terpadu + pencarian + filter modul/status faset, Export CSV, Reset Demo |
| UC1 Pre-Fatigue | Tap RFID operator, Tab 1A Live PVT (5 stimulus, `performance.now()`, lapse >500 ms, false start), Tab 1B Biometric (PPG, SpO2, HR, HRV, pupillometry) |
| UC2 Open Tailgate | Opsi 2B / 2A, trigger OPEN/CLOSED DT-017 & DT-100, buzzer Web Audio 880 Hz + Stop Buzzer, emulator HP Android, antrean offline store-and-forward + auto-sync |
| UC3 Truck Pairing | Label fisik `T-01` (target 5x) / `T-02` (target 7x), kamera `html5-qrcode` + fallback, diagram loading double-sided, display kabin |
| UC4 Stockpile 3D | Three.js point cloud / heatmap, slider cut-and-fill 0–100%, volume awal/terkeruk/sisa, simpan scan ke dashboard |

## Hotkey UC3 (aktif saat modul UC3 terbuka, diabaikan saat fokus di input atau dialog terbuka)

- `1` kunci T-01 · `2` kunci T-02
- `Space` atau `+` tambah 1 bucket
- `R` reset sesi loading

## Reset & persistensi

- State tersimpan di `localStorage` (`halcom-command-suite-v1`) termasuk modul aktif, tema (dark/light), status sidebar, antrean offline, dan progres UC4.
- Tombol **Reset Demo** di footer sidebar (ikon di mode collapse) / dashboard / Command Palette mengembalikan seluruh data ke seed (12 log, FIT 2, NEED REST 1, UNFIT 1, insiden OPEN 1, ritase 3, stockpile 18.450 m³). Preferensi tema & sidebar tidak ikut di-reset.

## Shell & navigasi

- Tema shadcn **Neutral / Zinc** (Light & Dark, default Dark) dengan token CSS `oklch`: Light background `#ffffff`, sidebar `#f4f4f5`, card `#ffffff`, border `#e4e4e7`, primary `#18181b`; Dark background `#09090b`, sidebar `#111113`, card `#18181b`, border `#27272a`, primary `#fafafa`. Toggle cepat di topbar atau tombol `D` (diabaikan saat mengetik di input/select/contentEditable atau dialog terbuka).
- Sidebar kiri collapse-able (`w-64` ↔ rail ikon 68px): Overview, Operational Modules dengan badge status live (UC1 kesiapan operator, UC2 insiden OPEN & antrean offline, UC3 `LIVE AI`), status sistem, Reset Demo, info presenter.
- Topbar sticky: tombol sidebar, breadcrumb dinamis, pemicu Command Palette (`Ctrl+K` / `⌘K`), Network Mode Pill (`Online` / `Offline Mode` + antrean + `Sync Now`), toggle tema.
- Command Palette: navigasi 5 modul + aksi cepat (Export CSV, Toggle Offline Mode, Ganti Tema, Reset Demo).
- Central Dashboard: 4 KPI card, bento 4 modul, log aktivitas terpadu dengan pencarian, filter modul, filter status faset (`FIT`, `UNFIT`, `OPEN`, `COMPLETE`, `Synced from Offline`), dan Export CSV sesuai filter.
- 100% offline: tanpa font/gambar/CDN eksternal; font memakai system stack.
