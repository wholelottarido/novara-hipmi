# Deployment Guide

> Dokumen ini hanya panduan. Tidak ada agen yang boleh men-deploy, mengubah EasyPanel/VPS, DNS, firewall,
> atau mengakses database production tanpa izin terpisah dari owner. Secret asli tidak boleh ditulis di sini.

## Keputusan deployment (owner, 2026-12-06)

- Build memakai **builder bawaan EasyPanel: Railpack**, langsung dari repository GitHub (root monorepo).
- **Tidak** memakai Dockerfile, Docker Compose, GitHub Container Registry, atau GitHub Actions untuk build image.
- Tahap pertama: hanya **frontend preview** untuk review klien (desain, UI/UX, motion). Backend dan PostgreSQL
  production **belum dipakai** dan tidak boleh disambungkan.

Alasan memilih Railpack (sumber: dokumentasi resmi, diperiksa 2026-12-06):

- EasyPanel menyatakan Nixpacks dalam *maintenance mode* dan merekomendasikan Railpack untuk aplikasi tanpa Dockerfile
  (https://easypanel.io/docs/builders).
- Halaman Node Nixpacks hanya mencantumkan Node 16–23; Node 24 tidak tercantum (https://nixpacks.com/docs/providers/node).
- Railpack memilih versi Node dari `RAILPACK_NODE_VERSION` (prioritas tertinggi), lalu `engines.node`, `.nvmrc`;
  mendukung npm workspaces tanpa konfigurasi khusus dan meng-cache `.next/cache` (https://railpack.com/languages/node).
- EasyPanel menyediakan env service saat build dan runtime, sehingga `NEXT_PUBLIC_*` ikut tertanam saat `next build`
  (https://easypanel.io/docs/builders).

---

## Service `frontend-preview` — konfigurasi siap salin

Buka EasyPanel → project **`hipmi-padel`** → **+ Service → App**. Jangan membuat ulang atau mengubah service `postgres`.

### 1. General

| Field | Nilai |
|---|---|
| Service Name | `frontend-preview` |

### 2. Source

| Field | Nilai |
|---|---|
| Source Type | **GitHub** |
| Owner | `wholelottarido` |
| Repository | `novara-hipmi` (https://github.com/wholelottarido/novara-hipmi) |
| Branch | `main` |
| Build Path | `/` |

Repository privat membutuhkan GitHub token/akses yang dihubungkan di pengaturan EasyPanel. Build Path harus `/`
(root) karena frontend bergantung pada workspace `packages/contracts` dan `package-lock.json` di root.

### 3. Build

Pilih **Railpack secara eksplisit** (tanpa memilih, EasyPanel jatuh ke Nixpacks). Biarkan field **Version**
(versi builder Railpack) pada default.

| Field | Nilai |
|---|---|
| Build Method | **Railpack** |
| Install Command | `npm ci --include=dev --workspace @hipmi/contracts --workspace frontend --no-audit --no-fund` |
| Build Command | `npm run build:frontend` |
| Start Command | `npm run start:frontend` |

Penjelasan:

- **Install** hanya memasang dependensi workspace `@hipmi/contracts` dan `frontend` (express, prisma, pg, dll. tidak
  ikut), memakai `package-lock.json` root. `--include=dev` wajib karena `NODE_ENV=production` akan melewati
  devDependencies yang dibutuhkan build (TypeScript, Tailwind/PostCSS).
- **Build** = `npm run build -w @hipmi/contracts && npm run build -w frontend` (contracts dulu, lalu Next.js).
  Tidak ada build backend, `prisma generate`, migration, seed, atau koneksi database.
- **Start** = `next start -H 0.0.0.0` dari workspace frontend; port dibaca dari env `PORT`.

### 4. Environment

Tempel ke tab **Environment** (format `.env`). Tidak ada secret di sini.

```env
NEXT_PUBLIC_PREVIEW_MODE=true
NODE_ENV=production
PORT=3000
NEXT_TELEMETRY_DISABLED=1
NODE_OPTIONS=--max-old-space-size=1536
RAILPACK_NODE_VERSION=24.11.1
```

| Variabel | Fungsi |
|---|---|
| `NEXT_PUBLIC_PREVIEW_MODE=true` | Client Review Mode. **Dibaca saat build**: mengubahnya wajib diikuti Deploy ulang (rebuild). |
| `NODE_ENV=production` | Build dan runtime produksi Next.js. |
| `PORT=3000` | Port proses di dalam container; harus sama dengan target port domain. |
| `NEXT_TELEMETRY_DISABLED=1` | Matikan telemetri Next.js. |
| `NODE_OPTIONS=--max-old-space-size=1536` | Batasi heap Node agar build tidak menghabiskan RAM VPS 2 GB. |
| `RAILPACK_NODE_VERSION=24.11.1` | Kunci Node 24 (sesuai `.nvmrc` dan `engines`). |

**Jangan** menambahkan `DATABASE_URL`, `SESSION_SECRET`, `BACKEND_INTERNAL_URL`, atau kredensial apa pun ke service ini.

### 5. Domain, port dan HTTPS

Tab **Domains**:

| Field | Nilai |
|---|---|
| Host | domain otomatis EasyPanel (mis. `frontend-preview.<server>.easypanel.host`) atau subdomain milik owner |
| Path | `/` |
| Protocol (internal) | `HTTP` |
| Port (target) | `3000` |
| HTTPS | aktifkan |

- Target port harus sama dengan `PORT` (3000). Aplikasi mendengarkan `0.0.0.0`, sesuai syarat EasyPanel.
- Subdomain sendiri: buat DNS **A record** ke IP VPS, tunggu propagasi, lalu tambahkan sebagai domain dan aktifkan HTTPS.
  Penerbitan sertifikat (Let's Encrypt) diatur dari pengaturan domain di UI EasyPanel; detail resolver tidak tercantum
  di dokumentasi yang diperiksa, jadi verifikasi di UI. Domain final acara masih ditunda (launch gate).
- Tab **Ports** tidak perlu diisi (hanya untuk TCP/UDP non-HTTP).

### 6. Deploy dan verifikasi setelah deploy

1. **Save** pada Source, Build, Environment (menyimpan builder tidak otomatis deploy), lalu **Deploy**.
2. Di log build pastikan: Node `v24.x`, install hanya 2 workspace, `✓ Compiled successfully`, daftar route tampil.
3. Di log runtime pastikan: `Network: http://0.0.0.0:3000` dan `✓ Ready`.
4. Buka domain dan cek:
   - [ ] Badge **PREVIEW** muncul di pojok kanan bawah. **Jika badge tidak muncul, preview flag tidak masuk ke build:
     hentikan review, periksa env lalu Deploy ulang** (tanpa flag, halaman login admin aktif dan mencoba memanggil API).
   - [ ] `/admin` dan `/admin/login` menampilkan "Coming soon", tanpa form login.
   - [ ] `/robots.txt` berisi `Disallow: /`; header respons memuat `X-Robots-Tag: noindex, nofollow`.
   - [ ] Hero, foto, font Archivo Black/DM Sans, animasi masuk, parallax, scroll reveal, menu mobile dan FAQ berjalan.
   - [ ] Tidak ada request ke `/api/*` di DevTools Network.
5. Bagikan URL ke klien sebagai **preview**; data acara masih TBA.

Rollback: Deployments → pilih deployment sebelumnya / redeploy commit sebelumnya.

---

## Troubleshooting

| Gejala | Penyebab umum | Tindakan |
|---|---|---|
| Build berhenti, `exit code 137`, `Killed`, atau `JavaScript heap out of memory` | RAM 2 GB habis saat `next build` | Deploy saat service lain sepi; turunkan `NODE_OPTIONS=--max-old-space-size=1024`; pastikan Install Command workspace-scoped (bukan `npm ci` penuh). Menambah **swap** di VPS adalah perubahan server yang butuh izin terpisah (launch gate). |
| `npm ci` gagal: lockfile tidak sinkron | `package-lock.json` tidak ikut commit / berbeda | Jalankan `npm install` lokal, commit `package-lock.json` root, push, deploy ulang. |
| npm gagal menemukan workspace `frontend` / `@hipmi/contracts` | Build Path bukan `/` (build berjalan di subfolder) | Set Build Path `/`. |
| `next: not found` / `Cannot find module '@hipmi/contracts'` | Install tidak memasang workspace frontend/contracts atau build contracts terlewat | Pakai Install Command dan Build Command persis seperti di atas. |
| Build memakai Node 18/20/22 | Versi tidak terbaca | Pastikan env `RAILPACK_NODE_VERSION=24.11.1`; periksa baris versi Node di log build. |
| Gagal mengunduh Google Fonts saat build | `next/font/google` mengunduh font saat build | Pastikan VPS punya akses keluar ke `fonts.googleapis.com` dan `fonts.gstatic.com`, lalu deploy ulang. |
| `502 Bad Gateway` / service unavailable | Target port domain ≠ `PORT`, atau proses belum siap | Samakan port 3000 di Domains dan env; cek log runtime ada `0.0.0.0:3000`. |
| Badge PREVIEW tidak muncul | `NEXT_PUBLIC_PREVIEW_MODE` tidak tersedia saat build | Periksa env, **Deploy ulang** (bukan hanya restart). |
| Gambar lambat pertama kali | Optimasi gambar Next.js (sharp) dibuat on-demand lalu di-cache | Normal untuk akses pertama; cache tidak persisten antar deploy. |

Peringatan build yang aman diabaikan: `npm warn install-scripts ... esbuild` (esbuild hanya dipakai tooling tes, bukan build Next.js).

---

## Hasil uji lokal konfigurasi ini (2026-12-06)

Disimulasikan pada salinan bersih repo (hanya file ter-track Git, tanpa `.env`/`node_modules`) dengan perintah
install/build/start yang sama persis. Lihat `TESTING_REPORT.md`.

- Install workspace-scoped: sukses, 95 dtk, dependensi backend tidak terpasang.
- Build: sukses, 41 dtk, puncak RAM proses node ±686 MB (diukur di Windows; Linux dapat berbeda).
- Start: `next start -H 0.0.0.0` mendengarkan `0.0.0.0:$PORT`, siap < 1 dtk.
- **Belum diverifikasi**: build sungguhan di Railpack/EasyPanel (Linux) — hanya dapat dibuktikan saat deploy pertama.

---

## Tahap berikutnya (belum diizinkan)

- Service backend (Express) dan sambungan ke `hipmi-padel_postgres:5432` / DB `novara_hipmi` memakai role runtime
  terpisah; migration via `prisma migrate deploy` sebagai langkah terkontrol dengan role migrasi dan backup terlebih dahulu.
- Routing satu origin: `/api/*` ke backend, sisanya ke frontend normal (tanpa `NEXT_PUBLIC_PREVIEW_MODE`).
- Penyimpanan bukti transfer di mount persisten privat dengan backup terpisah.

## Launch gates

- Tanggal, venue, harga, kuota, ukuran tim dan benefit yang disetujui panitia.
- Rekening resmi dan petugas rekonsiliasi.
- Privasi/consent, pembatalan/refund dan aturan kedatangan terpisah tim.
- Akun admin/developer production dan kredensial yang dirotasi.
- Domain/HTTPS, email pengirim, kesiapan merchant Midtrans dan callback URL.
- Firewall, swap/kapasitas, jadwal backup dan bukti restore.
- Fallback check-in mobile saat jaringan putus.
