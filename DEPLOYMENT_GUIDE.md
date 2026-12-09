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

**Terulang 2026-12-08** (deploy pertama service `frontend`; `backend` beberapa menit sebelumnya masih lolos):
`Failed to ensure mise is installed: ... fork/exec /tmp/railpack/mise/mise-2026.1.3: no such file or directory`.
Perbaikan (owner, SSH root ke VPS; container `easypanel.1.*`, bukan `easypanel-traefik`):

```sh
docker ps --format '{{.ID}}  {{.Names}}' | grep -i easypanel
docker exec -it <ID easypanel.1.*> sh
mkdir -p /tmp/railpack/mise && cd /tmp/railpack/mise
wget -O mise-2026.1.3 https://github.com/jdx/mise/releases/download/v2026.1.3/mise-v2026.1.3-linux-x64-musl
chmod +x mise-2026.1.3 && ./mise-2026.1.3 --version
exit
```

Lalu Deploy ulang. File berada di `/tmp` container EasyPanel: hilang bila container/VPS di-restart; ulangi langkah ini.

Terulang lagi ±1 jam kemudian (ID container EasyPanel berganti `9687aae381f3` → `549ca4b67767`: container dibuat ulang, `/tmp` kosong). Owner menyimpan binary di `/root/mise/bin/mise` (dari `/root/mise-musl.tar.gz`) dan script `/root/fix-mise.sh` (cari container `easypanel.1`, `docker cp` ke `/tmp/railpack/mise/mise-2026.1.3`, `chmod +x`, `--version`). Bila error mise muncul: jalankan `/root/fix-mise.sh`, lalu Deploy. Perbaikan permanen belum ditentukan.

**Terulang 2026-12-09** (rilis OWN-1208/1209). Kronologi (jam server WIB = UTC+7):
- 04:42 UTC: build `frontend` macet kuning di langkah `copy / /app`.
- ±04:49 UTC: semua container restart serentak (`easypanel`, `traefik`, `frontend`, `backend`, `postgres`), sementara `dockerd` sendiri tidak ikut restart. Dugaannya: EasyPanel melakukan restart/update.
- Setelah itu, setiap deploy gagal di tahap persiapan dengan error `fork/exec /tmp/railpack/mise/mise-2026.1.3: no such file or directory`. File-nya sebenarnya ada (±78 MB), tetapi Railpack mengunduh varian **glibc**, sedangkan container EasyPanel berbasis **Alpine (musl)**.
- Yang tidak membantu: menghapus folder cache (Railpack mengunduh varian glibc lagi) dan memasang `gcompat` (muncul `Error relocating ...: __res_init: symbol not found`; paket itu sudah dicopot lagi).
- Perbaikan yang berhasil (owner, di VPS):

```sh
C=$(docker ps --format '{{.Names}}' | grep '^easypanel\.1\.')
docker exec $C sh -c 'cd /tmp/railpack/mise \
 && wget -qO mise-musl https://github.com/jdx/mise/releases/download/v2026.1.3/mise-v2026.1.3-linux-x64-musl \
 && echo "408125218fbac0d5e6bc4851b8886db2141f6dbaf336b21d0e955b843386c1d7  mise-musl" | sha256sum -c - \
 && chmod 755 mise-musl && mv mise-musl mise-2026.1.3 && ./mise-2026.1.3 --version'
```

Checksum di atas berasal dari `SHASUMS256.txt` rilis resmi `jdx/mise` v2026.1.3. Perintah `--version` harus mencetak `2026.1.3 linux-x64`. Abaikan saran `mise self-update`: Railpack 0.17.1 mencari nama file persis `mise-2026.1.3`. Setelah perbaikan ini, build frontend lolos (Next.js compiled, 17 halaman).

Pelajaran:
- Sebelum deploy, pastikan tidak ada build lain yang sedang berjalan.
- Bila error `mise` muncul, langsung jalankan `/root/fix-mise.sh` atau perintah di atas. Jangan mengulang Deploy berkali-kali.
- RAM host sempit (sisa ±250–400 MB, swap terpakai ±1 GB). Deploy satu service dalam satu waktu.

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

## Tahap berikutnya — service `backend` dan `frontend` (mode normal)

> Disiapkan 2026-12-08 (F12-T01/T02), **belum dideploy**. Owner yang membuat service, mengisi secret dan menjalankan
> migration. Agent tidak mengakses EasyPanel, VPS maupun database production `novara_hipmi`.

Topologi: hanya `frontend` yang punya domain publik. Browser memanggil `/api/*` di origin frontend; Next.js
meneruskannya (rewrite) ke `backend` lewat jaringan internal EasyPanel. Backend **tanpa domain publik** dan PostgreSQL
tetap tanpa exposed port. Cookie sesi jadi satu origin (tanpa CORS lintas domain).

Urutan lengkapnya ada di **Panduan langkah demi langkah** di bawah. `frontend-preview` boleh tetap berjalan terpisah.

### Service `backend`

**Source** sama dengan `frontend-preview` (GitHub `wholelottarido/novara-hipmi`, branch `main`, Build Path `/`).

| Field | Nilai |
|---|---|
| Service Name | `backend` (hostname internal menjadi `hipmi-padel_backend`) |
| Build Method | **Railpack** |
| Install Command | `npm ci --include=dev --include=optional --libc=glibc --workspace @hipmi/contracts --workspace backend --no-audit --no-fund` |
| Build Command | `npm run build:backend` |
| Start Command | `npm run start:backend` |

- `build:backend` = build `@hipmi/contracts` → `prisma generate` (offline; client hasil generate tidak ada di Git) →
  `tsc`. Tidak menjalankan migration, seed, atau koneksi database. `prisma generate` tetap jalan walau `DATABASE_URL`
  tidak diteruskan ke build.
- `--include=dev` diperlukan untuk TypeScript dan Prisma CLI (dipakai juga untuk `migrate deploy` dari console).
- Start = `node dist/server.js`, mendengarkan `0.0.0.0:$PORT`. Health check: `GET /api/v1/health`.

**Mounts → Volume** (wajib, persisten):

| Field | Nilai |
|---|---|
| Name | `private-uploads` |
| Mount Path | `/data/private-uploads` |

Volume ini berisi bukti transfer dan gambar QRIS. Backup database **tidak** mencakup volume ini; jadwalkan backup terpisah.

**Environment** (placeholder; isi nilai asli langsung di EasyPanel, jangan di chat/Git):

```env
NODE_ENV=production
PORT=4000
RAILPACK_NODE_VERSION=24.11.1
NODE_OPTIONS=--max-old-space-size=512
DATABASE_URL=postgresql://<runtime_role>:<password>@hipmi-padel_postgres:5432/novara_hipmi
SESSION_SECRET=<acak minimal 32 karakter>
TICKET_ENCRYPTION_KEY=<32 byte acak base64>
FRONTEND_ORIGIN=https://<domain-frontend>
PUBLIC_SITE_URL=https://<domain-frontend>
TRUST_PROXY_HOPS=1
PRIVATE_UPLOAD_DIR=/data/private-uploads
ADMIN_SESSION_TTL_HOURS=8
REGISTRATION_HOLD_HOURS=24
PARTICIPANT_SESSION_DAYS=30
EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=<alamat pengirim>
SMTP_PASS=<app password>
EMAIL_FROM=HIPMI BEYOND THE COURT <alamat pengirim>
EMAIL_WORKER_INTERVAL_SECONDS=30
ADMIN_NOTIFY_EMAILS=<email panitia 1>,<email panitia 2>
```

| Variabel | Catatan |
|---|---|
| `DATABASE_URL` | Role **runtime** (least privilege: SELECT/INSERT/UPDATE/DELETE), bukan role migrasi/superuser. Host internal, tanpa port publik. |
| `SESSION_SECRET` | Buat dengan `openssl rand -base64 48`. Mengganti nilai = semua sesi admin/peserta keluar. |
| `TICKET_ENCRYPTION_KEY` | `openssl rand -base64 32`. Wajib di production. **Jangan diganti** setelah tiket terbit; simpan di password manager panitia. |
| `FRONTEND_ORIGIN` / `PUBLIC_SITE_URL` | URL publik frontend (`https://`, tanpa garis miring akhir). Dipakai untuk CSRF/origin check dan link di email. Ubah saat domain final ada. |
| `TRUST_PROXY_HOPS=1` | Satu reverse proxy (Traefik EasyPanel); rate limit dan cookie `secure` membaca IP/proto dari proxy. |
| `EMAIL_*` / `SMTP_*` | `EMAIL_DEV_ALLOWLIST` diabaikan di production: email **sungguhan** terkirim ke peserta. Gmail memakai App Password. |
| `ADMIN_NOTIFY_EMAILS` | (OWN-1209-2) Email panitia, dipisah koma, yang menerima notifikasi "Bukti transfer masuk" setiap peserta mengunggah bukti. Kosong = tanpa notifikasi. Butuh migration `20261209020000_admin_payment_notification`; isi env ini **setelah** `db:deploy` selesai (lihat "Rilis 2026-12-09"). |
| `REGISTRATION_HOLD_HOURS`, `PARTICIPANT_SESSION_DAYS` | Kebijakan sementara, konfirmasi panitia. Batas waktu bayar tidak lagi menahan slot (OWN-1209-1); slot terpakai saat bukti diunggah. |

Jangan isi `TEST_DATABASE_URL`, `HIPMI_ALLOW_PRODUCTION_DB`, `MIDTRANS_*` atau password admin di environment service.

**Domain**: tidak ada. Tab Domains dikosongkan; backend hanya dijangkau `frontend` melalui `http://hipmi-padel_backend:4000`.

### Migration terkontrol

Perintah lengkapnya ada di **Panduan langkah demi langkah** (langkah 4). Guard di `backend/prisma.config.ts` hanya
mengizinkan `migrate status|deploy` ke `novara_hipmi`, dan hanya dengan `HIPMI_ALLOW_PRODUCTION_DB=1`. Jangan pernah
menjalankan `migrate dev`, `migrate reset`, `db push` atau `db:seed` ke production.

### Bootstrap production (`npm run bootstrap:production -w backend`)

`admin:create` dan `db:seed` sengaja menolak production. Untuk database production yang baru dimigrasi dipakai
`backend/prisma/bootstrap-production.ts` (logika: `backend/src/infrastructure/production-bootstrap.ts`):

- Hanya berjalan bila database = `novara_hipmi`, `HIPMI_ALLOW_PRODUCTION_DB=1`, **dan** nama database diketik ulang
  sebagai konfirmasi. Database lain ditolak.
- Bila belum ada event: membuat event `hipmi-beyond-the-court` "HIPMI BEYOND THE COURT" berstatus **DRAFT**
  (pendaftaran tertutup), kategori Mini Tournament dan Fun Match **nonaktif** (harga 0, kuota 0, diisi lewat panel
  admin), dan mode pembayaran **MANUAL**. Jadwal, venue, benefit belum diisi (tampil TBA).
- Membuat satu akun admin. Password diketik tersembunyi (min. 12 karakter di production), disimpan sebagai hash.
- Aman diulang: event yang sudah ada tidak diubah; akun yang sudah ada dilewati kecuali `ADMIN_RESET_PASSWORD=1`
  (mengganti password dan mencabut sesi lama). Semua perubahan dalam satu transaksi + advisory lock, tercatat di audit log.
- Diuji pada database test lokal (`tests/production-bootstrap.integration.test.ts`, transaksi di-rollback) dan uji
  guard CLI tanpa koneksi. **Belum pernah dijalankan ke production.**

### Service `frontend` (mode normal)

Sama seperti `frontend-preview` (Source, Install Command, Start Command, Domain port 3000) dengan perbedaan:

| Field | Nilai |
|---|---|
| Service Name | `frontend` |
| Build Command | `BACKEND_INTERNAL_URL=http://hipmi-padel_backend:4000 npm run build:frontend` |

```env
NODE_ENV=production
PORT=3000
NEXT_TELEMETRY_DISABLED=1
NODE_OPTIONS=--max-old-space-size=1536
RAILPACK_NODE_VERSION=24.11.1
BACKEND_INTERNAL_URL=http://hipmi-padel_backend:4000
```

- **Jangan** mengisi `NEXT_PUBLIC_PREVIEW_MODE`. Log build wajib memuat `Client Review Mode: OFF`.
- **Insiden 2026-12-08:** env service `BACKEND_INTERNAL_URL` sampai ke `next build` dalam keadaan **kosong**, sehingga rewrite menjadi `/api/:path*` → `/api/:path*` (semua API 404, walau SSR ke backend berhasil). Karena itu nilainya ditulis langsung di Build Command; `scripts/build-frontend.mjs` kini memakai default `http://hipmi-padel_backend:4000` bila nilainya kosong pada build Linux/production (Railpack) dan mencetak `[build-frontend] /api rewrite -> ...` di log.
- `BACKEND_INTERNAL_URL` dibaca **saat build** (rewrite `/api/*` dibekukan ke hasil build). Mengubahnya wajib Deploy
  ulang. Tanpa nilai ini rewrite mengarah ke `localhost:4000` dan semua API gagal.
- Frontend tidak butuh `DATABASE_URL` atau secret apa pun.
- Build frontend memakan RAM paling besar; jangan deploy `frontend` dan `frontend-preview` bersamaan di VPS 2 GB.

### Verifikasi setelah deploy (owner)

- [ ] `https://<domain-frontend>/api/v1/health` merespons sukses (membuktikan rewrite → backend).
- [ ] Tidak ada badge PREVIEW; `/admin/login` menampilkan form login.
- [ ] Login admin berhasil, pengaturan acara terbuka, jadwal/harga/kuota diisi sesuai keputusan panitia.
- [ ] Pendaftaran tetap **tertutup** (event DRAFT) sampai launch gates terpenuhi.
- [ ] Uji email ke alamat panitia sendiri sebelum dibuka untuk peserta.

Penyimpanan bukti transfer memakai volume `private-uploads` di atas; backup volume terpisah dari backup DB.

## Panduan langkah demi langkah (owner)

Semua langkah dijalankan owner di EasyPanel. Jangan menempel password/URL database ke chat. Centang tiap langkah;
bila ada error, berhenti dan salin pesan error-nya (tanpa secret) untuk dianalisis.

**Langkah 0 — Siapkan secret (di komputer sendiri, simpan di password manager)**

- [ ] `SESSION_SECRET`: `openssl rand -base64 48`
- [ ] `TICKET_ENCRYPTION_KEY`: `openssl rand -base64 32` (jangan pernah diganti setelah tiket terbit)
- [ ] App Password Gmail untuk email pengirim (Akun Google → Keamanan → Verifikasi 2 langkah → Sandi aplikasi)
- [ ] Password akun admin panitia (min. 12 karakter) dan, bila perlu, akun DEVELOPER + password developer terpisah
- Tanpa OpenSSL: Git Bash di Windows sudah menyertakan `openssl`.

**Langkah 1 — Role database (service `postgres` → Console, sekali saja)**

Buka `psql` sebagai superuser, lalu buat role runtime (password diketik sendiri di console):

```sql
CREATE ROLE hipmi_runtime LOGIN PASSWORD '<password-runtime>';
GRANT CONNECT ON DATABASE novara_hipmi TO hipmi_runtime;
\c novara_hipmi
GRANT USAGE ON SCHEMA public TO hipmi_runtime;
-- Tabel/sequence yang nanti dibuat role migrasi otomatis bisa dipakai runtime:
ALTER DEFAULT PRIVILEGES FOR ROLE <role_migrasi> IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hipmi_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE <role_migrasi> IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO hipmi_runtime;
```

`<role_migrasi>` = role pemilik database yang dipakai untuk migration (mis. user bawaan service postgres). Bila role
runtime belum sempat dibuat, sementara boleh memakai role pemilik, tapi catat sebagai utang launch gate.

**Langkah 1b — Pisahkan akses database dev dan production (sekali saja, Console `postgres`)**

Dua database di server PostgreSQL yang sama: `novara_hipmi_dev` (development, dipakai laptop lewat SSH tunnel,
role `novara_dev`) dan `novara_hipmi` (production, dipakai service `backend`, role `hipmi_runtime` + role migrasi).
Kunci supaya tiap role hanya bisa masuk ke database miliknya. Jalankan berurutan (GRANT dulu, baru REVOKE):

```sql
-- Production: hanya role production yang boleh connect.
GRANT CONNECT ON DATABASE novara_hipmi TO hipmi_runtime, <role_migrasi>;
REVOKE CONNECT ON DATABASE novara_hipmi FROM PUBLIC;
REVOKE CONNECT ON DATABASE novara_hipmi FROM novara_dev;
-- Development: hanya role dev yang boleh connect.
GRANT CONNECT ON DATABASE novara_hipmi_dev TO novara_dev;
REVOKE CONNECT ON DATABASE novara_hipmi_dev FROM PUBLIC;
```

Cek: `\l` menampilkan hak akses (`Access privileges`) kedua database; `novara_dev` tidak boleh tercantum di `novara_hipmi`.
Superuser tetap bisa mengakses keduanya (dipakai hanya untuk administrasi).

**Langkah 2 — Backup**

- [ ] Buat backup `novara_hipmi` (tab Backups service `postgres`, atau Console: `pg_dump -U <role> -d novara_hipmi -Fc -f /tmp/pra-migrasi.dump`
  lalu unduh/salin ke luar container). Deploy pertama: database masih kosong, backup tetap dibuat sebagai titik kembali.

**Langkah 3 — Service `backend`**

- [ ] + Service → App `backend`; isi Source, Build, Volume dan Environment sesuai section **Service `backend`** di atas.
  `DATABASE_URL` memakai role **runtime**.
- [ ] Save semua tab → **Deploy**. Log build harus berakhir dengan `tsc` tanpa error.
- [ ] Log runtime: `Backend listening on port 4000.` (query ke tabel belum jalan sampai langkah 4 selesai; itu wajar).

**Langkah 4 — Migration (service `backend` → Console)**

Jalankan dari folder aplikasi (default `/app`). URL role migrasi diketik tersembunyi agar tidak masuk riwayat shell:

```sh
printf 'URL role migrasi: '; stty -echo; read MIGRATION_URL; stty echo; echo
HIPMI_ALLOW_PRODUCTION_DB=1 DATABASE_URL="$MIGRATION_URL" npm run db:status -w backend
HIPMI_ALLOW_PRODUCTION_DB=1 DATABASE_URL="$MIGRATION_URL" npm run db:deploy -w backend
HIPMI_ALLOW_PRODUCTION_DB=1 DATABASE_URL="$MIGRATION_URL" npm run db:status -w backend
unset MIGRATION_URL
```

- [ ] `db:status` terakhir: *Database schema is up to date*.
- [ ] Bila tabel dibuat sebelum `ALTER DEFAULT PRIVILEGES` (langkah 1), berikan hak sekali secara manual:
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hipmi_runtime;` dan
  `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hipmi_runtime;`

**Langkah 5 — Bootstrap event + akun admin (service `backend` → Console)**

Memakai `DATABASE_URL` service (role runtime). Script akan meminta konfirmasi nama database lalu password (tidak tampil):

```sh
HIPMI_ALLOW_PRODUCTION_DB=1 ADMIN_EMAIL=<email-admin-panitia> npm run bootstrap:production -w backend
```

- [ ] Output: `Bootstrap selesai: event hipmi-beyond-the-court dibuat (DRAFT, ...); akun ADMIN dibuat.`
- [ ] Akun developer (opsional, untuk menu Metode pembayaran):
  `HIPMI_ALLOW_PRODUCTION_DB=1 ADMIN_ROLE=DEVELOPER ADMIN_EMAIL=<email-dev> npm run bootstrap:production -w backend`
  (event dilewati otomatis; isi password developer yang **berbeda**).
- Bila console menolak input tersembunyi ("Terminal tidak interaktif"), isi password lewat variabel tersembunyi:
  `printf 'Password: '; stty -echo; read ADMIN_PASSWORD; stty echo; echo; export ADMIN_PASSWORD`, tambahkan
  `BOOTSTRAP_CONFIRM=novara_hipmi` pada perintah, lalu `unset ADMIN_PASSWORD` sesudahnya.
- [ ] **Restart** service `backend`.

**Langkah 6 — Service `frontend` (mode normal)**

- [ ] + Service → App `frontend` sesuai section **Service `frontend` (mode normal)**; pastikan `BACKEND_INTERNAL_URL`
  sudah terisi **sebelum** Deploy.
- [ ] Domain: port 3000, HTTPS aktif. Bila domain berbeda dari yang diisi di `FRONTEND_ORIGIN`/`PUBLIC_SITE_URL`
  backend, perbarui env backend lalu restart.
- [ ] Log build: `Client Review Mode: OFF`.

**Langkah 7 — Verifikasi dan isi data acara**

- [ ] `https://<domain>/api/v1/health` sukses; halaman utama tanpa badge PREVIEW.
- [ ] Login `/admin/login` dengan akun dari langkah 5.
- [ ] Pengaturan acara: nama & jadwal, venue, technical meeting, benefit, prizepool, harga (Fun Match Rp175.000 dst.),
  kuota, ukuran tim, rekening/QRIS pembayaran manual. Aktifkan kategori hanya setelah data disetujui panitia.
- [ ] Uji pendaftaran memakai email panitia sendiri: instruksi pembayaran, unggah bukti, approve, tiket + email QR.
  Data uji ini nyata di production: tandai dan batalkan/hapus lewat panel sebelum dibuka untuk umum.
- [ ] Event tetap **DRAFT** sampai launch gates di bawah terpenuhi.

Rollback: Deployments → redeploy commit sebelumnya. Migration tidak di-rollback otomatis: pulihkan dari backup
langkah 2 bila skema rusak (konsultasikan dulu).

## Pemisahan database development dan production

| | Development | Production |
|---|---|---|
| Database | `novara_hipmi_dev` (+ lokal `hipmi_padel_dev`, tes `hipmi_padel_test`) | `novara_hipmi` |
| Dipakai oleh | `npm run dev` di laptop lewat SSH tunnel `127.0.0.1:15432` | service EasyPanel `backend` (`hipmi-padel_postgres:5432`) |
| Role | `novara_dev` | `hipmi_runtime` (aplikasi), role migrasi (hanya `db:deploy`) |
| File upload | `backend/.private-uploads` di laptop | volume `/data/private-uploads` |
| Email | hanya ke `EMAIL_DEV_ALLOWLIST`, sisanya file pratinjau | email sungguhan ke peserta |

Pengaman di kode (berlaku otomatis):
- Backend dengan `NODE_ENV` selain production hanya mau start memakai DB dev/lokal yang di-allowlist dan menolak `novara_hipmi`.
- Backend `NODE_ENV=production` hanya mau start memakai `novara_hipmi` dan menolak DB dev/test (`assertProductionDatabase`).
- Prisma CLI menolak production kecuali `migrate deploy|status` dengan `HIPMI_ALLOW_PRODUCTION_DB=1`; `db:seed` dan `admin:create` hanya untuk dev; `bootstrap:production` hanya untuk production.
- Tes otomatis hanya memakai `hipmi_padel_test` lokal.

Pengaman di server: hak `CONNECT` per role (Langkah 1b). Data tidak pernah disalin antar database; isi production
(event, harga, rekening, akun admin) diisi ulang lewat panel admin production, bukan disalin dari dev.

## Launch gates

- Tanggal, venue, harga, kuota, ukuran tim dan benefit yang disetujui panitia.
- Rekening resmi dan petugas rekonsiliasi.
- Privasi/consent, pembatalan/refund dan aturan kedatangan terpisah tim.
- Akun admin/developer production dan kredensial yang dirotasi.
- Domain/HTTPS, email pengirim, kesiapan merchant Midtrans dan callback URL.
- Firewall, swap/kapasitas, jadwal backup dan bukti restore.
- Fallback check-in mobile saat jaringan putus.

## Rilis 2026-12-09 (OWN-1208, OWN-1209) — urutan deploy

Isi rilis: batal/hapus peserta, slot dihitung saat bukti diunggah, notifikasi panitia saat bukti masuk, menu Laporan (cetak/PDF + CSV, banner kop), undo check-in, catatan cek Spam. Satu migration: `20261209020000_admin_payment_notification` (hanya menambah nilai enum `EmailKind`).

Console EasyPanel berjalan di container yang sedang aktif, jadi `db:deploy` baru melihat file migration ini setelah backend versi baru terdeploy. Karena itu `ADMIN_NOTIFY_EMAILS` dibiarkan kosong sampai migration selesai: tanpa env itu backend baru tidak pernah menulis nilai enum baru, sehingga aman berjalan beberapa menit sebelum migration.

1. [ ] Semua perubahan sudah di-commit dan di-push ke `main`.
2. [ ] Backup `novara_hipmi` (Langkah 2).
3. [ ] Service `backend`: pastikan `ADMIN_NOTIFY_EMAILS` belum diisi → **Deploy**. Log: `Backend listening on port 4000.`
4. [ ] Console `backend`: perintah Langkah 4 (`db:status` → `db:deploy` → `db:status`). Hasil: migration `20261209020000_admin_payment_notification` diterapkan, *Database schema is up to date*.
5. [ ] Environment `backend`: isi `ADMIN_NOTIFY_EMAILS` (dua email panitia, dipisah koma) → Save → **Deploy** ulang backend.
6. [ ] Service `frontend` → **Deploy**.
7. [ ] Verifikasi (pakai data berlabel TEST, lalu hapus lewat Peserta → Tindakan admin → Hapus permanen):
   - `/api/v1/health` sukses, login admin, menu **Laporan** muncul dan bisa dicetak / unduh CSV.
   - Daftar TEST → email konfirmasi memuat no. registrasi. Unggah bukti → email "Bukti transfer masuk" sampai ke kedua alamat panitia (cek Spam).
   - Scanner: check-in TEST lalu "Batalkan check-in".
   - Sisa slot di halaman pembayaran sesuai: pendaftar yang belum unggah bukti tidak lagi memakan kuota.

Progres aktual (2026-12-09):
- Langkah 1–4 selesai: backend versi baru terdeploy dan migration production diterapkan.
- Langkah 6: build frontend sempat gagal karena Railpack/`mise` (lihat "Catatan sementara: Mise di container EasyPanel"). Setelah perbaikan musl, build frontend lolos pukul 06:29 UTC. Status akhir deploy (hijau) dan langkah 5 (`ADMIN_NOTIFY_EMAILS` + deploy ulang backend) masih menunggu konfirmasi owner.

Rollback: migration tidak perlu dibatalkan. Sebelum notifikasi pertama tercatat (langkah 5), cukup deploy ulang commit sebelumnya. Setelah itu, kode lama bisa gagal membaca baris outbox `ADMIN_PAYMENT_NOTIFICATION`; konsultasikan dulu sebelum rollback.

## Reset data peserta & tamu sebelum launch (OWN-1209-4)

Script ini menghapus **semua** data berikut:
- pendaftaran, termasuk yang sudah lunas, beserta anggota tim, bukti follow, pembayaran + bukti transfer, tiket, dan check-in;
- penukaran benefit;
- seluruh antrean/riwayat email;
- tamu + check-in tamu;
- webhook pembayaran.

Yang tetap aman: akun admin, pengaturan acara/jadwal/kategori/harga, metode pembayaran + QRIS, dan audit log. Script menambah satu baris audit `PARTICIPANT_DATA_PURGED` berisi jumlah data yang dihapus. Tidak ada migration.

Langkah (owner, dari **Console service `backend`**; role runtime cukup, password tidak perlu diketik):
1. Pastikan backend versi yang berisi script ini sudah terdeploy.
2. Buat backup `novara_hipmi` (Langkah 2). Backup DB **tidak** mencakup file bukti di folder upload.
3. Opsional: tutup pendaftaran sementara di Pengaturan acara. Jika ada pendaftaran baru di tengah proses, script membatalkan diri tanpa menghapus apa pun.
4. Pratinjau (tidak mengubah apa pun):
   ```sh
   HIPMI_ALLOW_PRODUCTION_DB=1 npm run purge:participants -w backend
   ```
   Periksa jumlah dan daftar no. registrasi, lalu cocokkan dengan menu Peserta.
5. Hapus:
   ```sh
   HIPMI_ALLOW_PRODUCTION_DB=1 PURGE_EXECUTE=1 npm run purge:participants -w backend
   ```
   Ketik persis frasa yang ditampilkan, misalnya `HAPUS 7 PESERTA 2 TAMU`. Hasil yang diharapkan: `Selesai: data peserta dan tamu dihapus; x/x file bukti dihapus ...`.
6. Cek panel admin: Peserta, Pembayaran, Tiket, Guest list, dan Laporan kosong; pengaturan acara dan harga tetap.

Jika Console tidak interaktif, tambahkan `PURGE_CONFIRM="HAPUS <n> PESERTA <m> TAMU"`. Alasan audit bawaan bisa diganti lewat `PURGE_REASON="..."`.

**Alternatif tanpa deploy backend (SQL langsung, 2026-12-09):**
- Gunakan `backend/prisma/purge-participants.sql`, dijalankan di Console service `postgres` dengan `psql -U ridho -d novara_hipmi` setelah backup.
- Bagian 1 adalah pratinjau. Bagian 2 adalah satu transaksi: lock tabel, catat audit `PARTICIPANT_DATA_PURGED` (jumlah data), hapus anak → induk, lalu tampilkan pengecekan. Perubahan baru permanen setelah owner mengetik `COMMIT;`; bila ada yang janggal, ketik `ROLLBACK;`.
- SQL ini tidak menghapus file bukti di `PRIVATE_UPLOAD_DIR`. Setelah COMMIT, file di subfolder `proofs/` dan `follows/` tidak lagi dirujuk siapa pun; hapus lewat Console `backend` bila perlu. Folder `qris/` jangan disentuh.
- Diuji di DB test lokal dengan ROLLBACK: semua data peserta 0, konfigurasi tetap, audit tercatat, rollback memulihkan semuanya.

## Catatan backend untuk launch (dicatat 2026-12-07, belum dideploy)

Belum ada service backend di EasyPanel. Saat backend dibuat nanti (F12-T01), selain `DATABASE_URL` dan `SESSION_SECRET` wajib:

- `TICKET_ENCRYPTION_KEY` — 32 byte acak dalam base64 (mis. `openssl rand -base64 32`). Mengenkripsi token QR tiket yang tersimpan. **Production menolak start tanpa kunci valid.** Mengganti kunci membuat tiket yang sudah terbit tidak bisa ditampilkan ulang, jadi simpan dan backup di password manager panitia.
- `PRIVATE_UPLOAD_DIR` — arahkan ke **volume persisten** (bukti pembayaran & gambar QRIS). Backup database tidak menyertakan file ini; backup volume terpisah.
- `REGISTRATION_HOLD_HOURS` (default 24) dan `PARTICIPANT_SESSION_DAYS` (default 30) — kebijakan sementara, konfirmasi dengan panitia.
