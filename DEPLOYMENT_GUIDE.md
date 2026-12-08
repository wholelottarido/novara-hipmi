# Deployment Guide

> Dokumen ini hanya panduan. Tidak ada agen yang boleh men-deploy, mengubah EasyPanel/VPS, DNS, firewall,
> atau mengakses database production tanpa izin terpisah dari owner. Secret asli tidak boleh ditulis di sini.

## Status aktual (dilaporkan owner, 2026-12-06)

| Item | Status |
|---|---|
| Frontend preview | **Terdeploy** via EasyPanel Railpack: https://hipmi-padel-frontend-preview.gxn8si.easypanel.host/ — HTTP/2 200, replica 1/1, HTTPS aktif, header noindex terverifikasi |
| VPS | RAM fisik 1,9 GiB + swap 2 GiB |
| PostgreSQL | 18.7 di EasyPanel; production `novara_hipmi` (tidak dipakai); development `novara_hipmi_dev` (user `novara_dev`) |
| Akses DB dari laptop | SSH tunnel `127.0.0.1:15432`; DBeaver & Prisma terhubung; 2 migration ter-apply (22 tabel) |
| Backend production | Belum dideploy (butuh izin terpisah) |

Instrumentasi `scripts/native-preflight.mjs` dan `scripts/native-debug.cjs` tetap aktif di build untuk diagnosis bila error
native muncul lagi. Penyebab pasti kegagalan worker Turbopack pada deploy ke-3 tidak sempat dikonfirmasi karena deploy berikutnya
berhasil; tambahan swap 2 GiB di VPS kemungkinan berperan (belum terbukti).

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
| Install Command | `npm ci --include=dev --include=optional --libc=glibc --workspace @hipmi/contracts --workspace frontend --no-audit --no-fund` |
| Build Command | `npm run build:frontend:preview` |
| Start Command | `npm run start:frontend` |

Penjelasan:

- **Install** hanya memasang dependensi workspace `@hipmi/contracts` dan `frontend` (express, prisma, pg, dll. tidak
  ikut), memakai `package-lock.json` root. `--include=dev` wajib karena `NODE_ENV=production` akan melewati
  devDependencies yang dibutuhkan build (TypeScript, Tailwind/PostCSS).
- `--include=optional` memastikan binary native Linux (lightningcss, Tailwind oxide, Next SWC, sharp) ikut terpasang
  walaupun builder/env menyetel `omit=optional`. Binary itu **harus** tercatat di `package-lock.json` (lihat Root cause).
- `--libc=glibc` memberi tahu npm secara eksplisit bahwa image builder memakai glibc (Debian Trixie). Tanpa flag ini npm
  menebak libc dari isi `/usr/bin/ldd`; bila tebakan gagal, semua paket `libc: ["glibc"]` dilewati **tanpa error**
  (lihat Insiden lanjutan). Jangan pakai flag ini bila image builder berbasis musl/Alpine.
- Build diawali `[native-preflight]` yang mencetak libc runtime, hasil baca `/usr/bin/ldd`, dan binary native yang
  terpasang; build berhenti cepat dengan petunjuk bila binary wajib tidak ada.
- **Build** = `node scripts/build-frontend.mjs --preview`: memaksa `NEXT_PUBLIC_PREVIEW_MODE=true` dan
  `NEXT_TELEMETRY_DISABLED=1` di dalam perintah build, lalu build `@hipmi/contracts` → frontend. Tidak bergantung pada
  penerusan env oleh Railpack. Tidak ada build backend, `prisma generate`, migration, seed, atau koneksi database.
  Log build wajib memuat `[build-frontend] Client Review Mode: ON` dan `[next.config] Client Review Mode: ON (baked into this build)`.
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
| `NEXT_PUBLIC_PREVIEW_MODE=true` | Client Review Mode (cadangan; Build Command `build:frontend:preview` sudah memaksanya ON). Dibaca saat build: perubahan wajib Deploy ulang. |
| `NODE_ENV=production` | Build dan runtime produksi Next.js. |
| `PORT=3000` | Port proses di dalam container; harus sama dengan target port domain. |
| `NEXT_TELEMETRY_DISABLED=1` | Matikan telemetri Next.js. |
| `NODE_OPTIONS=--max-old-space-size=1536` | Batasi heap Node agar build tidak menghabiskan RAM VPS 2 GB (bila env diteruskan ke build). |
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
2. Di log build pastikan: Node `v24.11.1`, `[build-frontend] Client Review Mode: ON`, `[next.config] Client Review Mode: ON (baked into this build)`, `✓ Compiled successfully`, daftar route tampil, dan **tidak** ada pesan telemetry.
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

## Insiden build 2026-12-06: `Cannot find module '../lightningcss.linux-x64-gnu.node'`

**Gejala (EasyPanel, Railpack 0.17.1, Debian Trixie glibc, Node 24.11.1, npm 11.6.2):** Railpack, Mise, Node, npm ci dan
build contracts lulus; `next build` (Turbopack) gagal saat memproses `globals.css` lewat `@tailwindcss/postcss` →
`@tailwindcss/node` → `lightningcss`.

**Root cause (terbukti):** `package-lock.json` hanya mencatat binary native **Windows** (`lightningcss-win32-x64-msvc`,
`@tailwindcss/oxide-win32-x64-msvc`, `@next/swc-win32-x64-msvc`, `@img/sharp-win32-x64`) dan tidak satu pun varian Linux.
Lockfile itu dibuat ulang di Windows di atas `node_modules` yang sudah ada — bug npm yang dikenal (npm/cli#4828) membuat
npm hanya merekam optional dependency platform lokal. `npm ci` memasang persis isi lockfile, sehingga di Linux binary
`lightningcss.linux-x64-gnu.node` tidak pernah ada. Direproduksi di WSL Ubuntu (Node 24.11.1, npm 11.6.2): lockfile lama →
error identik; lockfile baru → build sukses.

**Perbaikan:** lockfile dibuat ulang dari salinan bersih tanpa `node_modules` (`npm install --package-lock-only`). Semua
binary platform kini tercatat pada versi yang sama dengan paket induknya; **tidak ada versi dependency aplikasi yang berubah**
(lihat TESTING_REPORT). Tes `frontend/tests/lockfile-natives.test.ts` gagal bila binary Linux/Windows hilang lagi.
Tidak ada perubahan `optionalDependencies`, desain, `globals.css`, konfigurasi Tailwind, atau Turbopack.

**Aturan ke depan:** jangan membuat ulang `package-lock.json` di atas `node_modules`. Untuk menambah/mengubah dependency,
jalankan `npm install <pkg>` lalu `npm run test:run -w frontend` (tes lockfile). Bila gagal, buat ulang lockfile dari
salinan bersih tanpa `node_modules`.

**Env tidak sampai ke build:** log build masih menampilkan pesan telemetry Next.js walau `NEXT_TELEMETRY_DISABLED=1`
diset — tanda env service tidak terlihat oleh `next build` di Railpack. Karena itu flag preview dan telemetry kini diset
di dalam Build Command (`build:frontend:preview`). `NODE_OPTIONS` juga mungkin tidak diterapkan saat build; puncak RAM build
terukur ±0,65–0,76 GB di Linux tanpa batas heap.

### Insiden lanjutan (deploy ulang 2026-12-06): lockfile sudah benar, binary tetap tidak terpasang

**Bukti dari log:** build memakai lockfile baru (`/app/node_modules/next` ter-hoist), `Client Review Mode: ON`, tanpa pesan
telemetry — tetapi tetap `Cannot find module '../lightningcss.linux-x64-gnu.node'`.

**Akar masalah:** npm 11.6.2 menentukan libc dari isi `/usr/bin/ldd` (mengandung `GNU C Library` → glibc, `musl` → musl),
baru jatuh ke laporan runtime Node bila file itu tidak ada. Bila isinya tidak dikenali, `libc` dianggap tidak diketahui dan
setiap paket bertanda `libc: ["glibc"]` dilewati diam-diam (`npm-install-checks`: `if (target.libc && !libc) libcOk = false`).
Lightningcss saat runtime tetap memilih varian `gnu` → error yang sama. Lingkungan builder EasyPanel yang dimodifikasi
(Mise varian musl) membuat deteksi ini tidak dapat diandalkan.

**Reproduksi (WSL, Node 24.11.1, npm 11.6.2, `/usr/bin/ldd` diganti stub tak dikenal via user namespace, tanpa root):**
tanpa flag → 0 varian lightningcss terpasang, `require` gagal dengan pesan identik; `--libc=glibc` → `lightningcss-linux-x64-gnu`
terpasang dan berjalan. Lihat TESTING_REPORT.

**Perbaikan:** Install Command + `--libc=glibc`; `scripts/native-preflight.mjs` dipanggil oleh `build:frontend` untuk
diagnosis dan fail-fast.

### Insiden lanjutan #2 (deploy ulang ke-3, 2026-12-06): binary terpasang, tetapi gagal dimuat di worker Turbopack

**Bukti dari log:** `[native-preflight]` semua `ok` (glibc 2.41, `/usr/bin/ldd` glibc), namun `next build` tetap
`Cannot find module '../lightningcss.linux-x64-gnu.node'`.

**Fakta penting:** `lightningcss/node/index.js` mencoba `require('lightningcss-linux-x64-gnu')`; bila **memuat** file `.node`
gagal (dlopen), error aslinya ditelan dan diganti `require('../lightningcss.linux-x64-gnu.node')` → pesan "Cannot find
module". Jadi pesan ini **tidak** berarti paket tidak ada. Dibuktikan di WSL: `.node` rusak → lightningcss melaporkan
"Cannot find module", padahal error asli "file too short".

**Hipotesis yang sudah disingkirkan:** paket tidak terpasang (preflight ok); `libgcc_s.so.1` hilang (Node sendiri tidak
bisa start tanpanya); kebutuhan glibc (binary hanya butuh GLIBC_2.14, container 2.41).

**Hipotesis tersisa:** dlopen gagal di worker PostCSS Turbopack saat build sedang memakan RAM (VPS 2 GB dipakai bersama
PostgreSQL/EasyPanel/Traefik), atau lingkungan worker berbeda.

**Instrumentasi (tanpa mengubah perilaku):**
- `scripts/native-preflight.mjs` kini benar-benar memuat setiap binary (di proses build dan lewat `node` di PATH) serta
  mencetak memori, swap, overcommit, cgroup, dan `NODE_OPTIONS`.
- `scripts/native-debug.cjs` dipreload ke semua proses Node `next build` (termasuk worker Turbopack) via
  `NODE_OPTIONS=--require`; bila dlopen gagal ia mencetak `[native-debug] dlopen FAILED ... error: <pesan asli> memory: ...`.
  Terverifikasi termuat di 14 proses termasuk `pool_entry-[turbopack-node]_transforms_postcss_ts…`, build tetap lulus.

**Yang perlu dikirim dari log deploy berikutnya:** semua baris `[native-preflight]` dan `[native-debug]`.
Tindakan lanjutan tergantung pesan aslinya (mis. `Cannot allocate memory` → jalankan build saat RAM longgar / tambah swap
dengan izin; perbedaan path/libc Node → sesuaikan versi Node/Mise).

## Catatan sementara: Mise di container EasyPanel

Sebelum insiden di atas, langkah Mise sempat gagal dan **diperbaiki manual oleh owner** dengan mengganti binary
`mise-2026.1.3` berbasis glibc menjadi **varian musl** di dalam container/builder EasyPanel. Ini perbaikan **sementara**
di sisi server (bukan di repository): bisa hilang saat builder/Railpack di-update atau container dibuat ulang. Jika Mise
gagal lagi, ulangi langkah tersebut atau perbarui versi Railpack/EasyPanel, lalu catat hasilnya di dokumen ini.

## Troubleshooting

| Gejala | Penyebab umum | Tindakan |
|---|---|---|
| Build berhenti, `exit code 137`, `Killed`, atau `JavaScript heap out of memory` | RAM 2 GB habis saat `next build` | Deploy saat service lain sepi; turunkan `NODE_OPTIONS=--max-old-space-size=1024`; pastikan Install Command workspace-scoped (bukan `npm ci` penuh). Menambah **swap** di VPS adalah perubahan server yang butuh izin terpisah (launch gate). |
| `npm ci` gagal: lockfile tidak sinkron | `package-lock.json` tidak ikut commit / berbeda | Jalankan `npm install` lokal, commit `package-lock.json` root, push, deploy ulang. |
| npm gagal menemukan workspace `frontend` / `@hipmi/contracts` | Build Path bukan `/` (build berjalan di subfolder) | Set Build Path `/`. |
| `next: not found` / `Cannot find module '@hipmi/contracts'` | Install tidak memasang workspace frontend/contracts atau build contracts terlewat | Pakai Install Command dan Build Command persis seperti di atas. |
| Build memakai Node 18/20/22 | Versi tidak terbaca | Pastikan env `RAILPACK_NODE_VERSION=24.11.1`; `.nvmrc` (24.11.1) menjadi cadangan; periksa baris versi Node di log build. |
| `Cannot find module '../lightningcss.linux-x64-gnu.node'` (atau `@next/swc-linux-x64-gnu`, `sharp`) | (1) Lockfile kehilangan binary Linux, atau (2) npm tidak bisa mendeteksi libc image | (1) pastikan tes lockfile lulus dan lockfile terbaru ter-push; (2) pastikan Install Command memuat `--libc=glibc`. Baca baris `[native-preflight]` di log build. |
| Log build tidak memuat `Client Review Mode: ON` | Build Command bukan `build:frontend:preview` | Ubah Build Command, Deploy ulang. |
| Gagal mengunduh Google Fonts saat build | `next/font/google` mengunduh font saat build | Pastikan VPS punya akses keluar ke `fonts.googleapis.com` dan `fonts.gstatic.com`, lalu deploy ulang. |
| `502 Bad Gateway` / service unavailable | Target port domain ≠ `PORT`, atau proses belum siap | Samakan port 3000 di Domains dan env; cek log runtime ada `0.0.0.0:3000`. |
| Badge PREVIEW tidak muncul | Build bukan mode preview | Pastikan Build Command `npm run build:frontend:preview` dan log memuat `Client Review Mode: ON`; **Deploy ulang**. |
| Gambar lambat pertama kali | Optimasi gambar Next.js (sharp) dibuat on-demand lalu di-cache | Normal untuk akses pertama; cache tidak persisten antar deploy. |

Peringatan build yang aman diabaikan: `npm warn install-scripts ... esbuild` (esbuild hanya dipakai tooling tes, bukan build Next.js).

---

## Hasil uji konfigurasi ini (2026-12-06)

Detail di `TESTING_REPORT.md`.

| Lingkungan | Lockfile | Install | Build | Start/halaman |
|---|---|---|---|---|
| Linux WSL Ubuntu (glibc 2.39), Node 24.11.1, npm 11.6.2 | **lama** | lulus, tetapi 5 binary Linux **tidak terpasang** | **GAGAL**: `Cannot find module '../lightningcss.linux-x64-gnu.node'` (identik EasyPanel) | — |
| Linux WSL, sama | **baru** | lulus, 5 binary Linux terpasang | lulus 50 dtk, puncak RSS 669 MB, `Client Review Mode: ON` tanpa env | 0.0.0.0, 9 rute OK, noindex, `/api` 404, badge ada, admin tanpa form, `/_next/image` (sharp) 200 |
| Windows, Node 24.7.0, npm 11.21.0 | baru | `npm ci` lulus, lockfile tidak berubah | lulus | dev & preview lulus |
| Linux WSL, `/usr/bin/ldd` tak dikenal (meniru builder EasyPanel), tanpa `--libc` | baru | lulus, 5 binary **tidak terpasang** | preflight gagal cepat (identik dengan log EasyPanel bila tanpa preflight) | — |
| Linux WSL, `/usr/bin/ldd` tak dikenal, **dengan `--libc=glibc`** | baru | lulus, 5 binary terpasang | lulus, peak RSS 643 MB | `/` 200, admin preview, `/api` 404, badge, sharp 200 |

**Belum diverifikasi:** build di Railpack/EasyPanel sungguhan — dibuktikan pada deploy berikutnya dengan checklist §6.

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

## Catatan backend untuk launch (dicatat 2026-12-07, belum dideploy)

Belum ada service backend di EasyPanel. Saat backend dibuat nanti (F12-T01), selain `DATABASE_URL` dan `SESSION_SECRET` wajib:

- `TICKET_ENCRYPTION_KEY` — 32 byte acak dalam base64 (mis. `openssl rand -base64 32`). Mengenkripsi token QR tiket yang tersimpan. **Production menolak start tanpa kunci valid.** Mengganti kunci membuat tiket yang sudah terbit tidak bisa ditampilkan ulang, jadi simpan dan backup di password manager panitia.
- `PRIVATE_UPLOAD_DIR` — arahkan ke **volume persisten** (bukti pembayaran & gambar QRIS). Backup database tidak menyertakan file ini; backup volume terpisah.
- `REGISTRATION_HOLD_HOURS` (default 24) dan `PARTICIPANT_SESSION_DAYS` (default 30) — kebijakan sementara, konfirmasi dengan panitia.
