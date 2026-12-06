# Testing Report

## Environment

- Date: 2026-12-06, Asia/Jakarta.
- Node observed: `v24.7.0`; repository requires `>=24.11.0 <25`.
- npm observed: `11.21.0`.
- Laragon active at `C:\laragon`; PostgreSQL 18.7 native ditambahkan 2026-12-06 (127.0.0.1:5433).

## Actual results

| Check | Result | Evidence/limitation |
|---|---|---|
| Workspace/UML/asset audit | PASS | Two UML pages inspected; all 69 manifest assets present and moved |
| Dependency installation | PASS | One root `package-lock.json`; `npm ci` completed |
| Root lint | PASS | Frontend, backend and contracts; zero warnings allowed |
| Root strict typecheck | PASS | All three workspaces |
| Root unit/integration tests | PASS | 3 files / 4 tests at foundation checkpoint |
| Root production build | PASS | Contracts and backend TypeScript; Next.js 16.5 static route build |
| Prisma schema validation | PASS | Prisma 7.10.1; placeholder loopback URL only |
| Prisma Client generation | PASS | Generated client is ignored by Git |
| Backend middleware tests | PASS | 2 files / 4 tests: health, validation privacy, invalid JSON, payload limit |
| PostgreSQL health/migration/seed | BLOCKED | Native Laragon PostgreSQL is not installed; no DB access attempted |
| Frontend motion/routes lint/type/test | PASS | Motion primitives and non-404 status routes pass workspace checks |
| Hallmark static sweep | PARTIAL | Actionable floor checks pass; explicit required headline triggers rule 19 |
| Hallmark render sweep | NOT_RUN | Optional `puppeteer-core` is not installed |
| Browser/visual QA | NOT_RUN | Five target viewport screenshots and reference comparison remain |

No payment, auth, registration, ticket, attendance or email scenario is reported as passing yet. Planned acceptance scenarios remain in `IMPLEMENTATION_PLAN.md`.

## 2026-12-06 — Claude Code checkpoint (F03-T02 auth HTTP, F04 landing)

| Check | Result | Evidence/limitation |
|---|---|---|
| Root lint | PASS | 0 error/warning di tiga workspace |
| Root typecheck | PASS | 0 error TS |
| Root tests | PASS | frontend 1, backend 4 file / 20 tes, contracts 2 = 23 tes |
| Root build | PASS | contracts, backend, Next.js (7 route: `/`, `/register`, `/register/[category]`, `/tiket`, `/admin/login`, `/icon.svg`, `/_not-found`) |
| Admin auth HTTP (in-memory repo) | PASS | login cookie flags, generic 401, unknown account, 422, rate limit 429 + Retry-After, origin reject, session restore, CSRF logout/forged token, expiry clears cookie, RBAC 401/403/200 + audit |
| `admin:create` CLI guards | PASS | menolak env tidak lengkap, password < 12, dan target non-loopback:5433 |
| Prisma repository / CLI terhadap DB nyata | NOT_RUN | PostgreSQL lokal belum ada |
| Browser QA landing (Edge via Playwright `channel: msedge`) | PASS | overflow-X 0 pada 1440/1024/768/360; headline satu baris per kata; menu mobile buka/Escape/fokus kembali; semua route 200 |
| Hydration / konsol | PASS | 0 error konsol pada reduced-motion, normal, dan JS nonaktif (sebelumnya ada hydration mismatch saat reduced-motion) |
| Konten tanpa JS / reduced-motion | PASS | hero dan FAQ opacity 1; mode normal reveal terpicu saat scroll (opacity efektif 1 setelah scroll pada 5 section) |
| Pembandingan pixel dengan prototype | NOT_RUN | file prototype tidak ada di workspace (DESIGN.md menggantikannya) |

**Catatan lingkungan:** Vitest 4 di Windows gagal ("failed to find the runner", 0 tes) bila cwd memakai huruf drive kecil (`c:\...`). Jalankan dari `C:\Users\...` (huruf besar). Ini quirk lingkungan, bukan kegagalan kode.

## 2026-12-06 — Claude Code checkpoint (UI primitives, admin login, PostgreSQL 18)

| Check | Result | Evidence/limitation |
|---|---|---|
| PostgreSQL health | PASS | `pg_isready` 127.0.0.1:5433; `psql` hipmi_dev → 18.7 pada dev dan test |
| Migration awal | PASS | `20261206060112_init` di dev (migrate dev) dan test (migrate deploy), 22 tabel masing-masing |
| Seed aman | PASS | 1 event DRAFT, 2 kategori harga 0/kuota 0/nonaktif |
| Integration auth (PostgreSQL test DB) | PASS | sesi hash tersimpan, logout mencabut sesi, audit FAILED/SUCCEEDED/LOGOUT tanpa email |
| UI primitives unit | PASS | 9 tes: aria wiring field, toggle password, button loading, role alert/status, mapping error, apiRequest (429/network/5xx) |
| Login E2E browser | PASS | lihat IMPLEMENTATION_STATUS; dialog terpusat di 1280 & 390, Escape menutup dan fokus kembali |
| Root lint / typecheck / tests / build | PASS | 33 tes total |
| Pembandingan hero foto | NOT_RUN | menunggu foto dari owner |

## 2026-12-06 — Claude Code checkpoint (aset foto + hero foto)

| Check | Result | Evidence/limitation |
|---|---|---|
| Verifikasi visual 234 kandidat foto | PASS | 228 diterima, 6 ditolak dengan alasan tercatat di `PHOTO_LIBRARY.json` |
| Tes manifest foto (frontend) | PASS | setiap file ada, lisensi termasuk daftar tanpa atribusi, URL sumber valid |
| SVG ikon eksternal | PASS | tidak ada skrip/handler/link eksternal |
| Kontras hero berbasis foto | PASS | min 5.9:1 di 5 lebar layar |
| Art direction hero | PASS | sumber landscape ≥1024px, portrait <1024px |
| Root lint/typecheck/tests/build | PASS | 34 tes |
| Unduh ulang library (penuh) | NOT_RUN | hanya smoke test SAMPLE=1 (3 sumber) |

## 2026-12-06 — Claude Code: frontend-preview deployment readiness (Client Review Mode)

Simulasi EasyPanel pada salinan bersih repo (`git ls-files -co --exclude-standard`, tanpa `.env`/`node_modules`), Windows + Node 24.7.0, npm 11.21.0.

| Check | Result | Evidence/limitation |
|---|---|---|
| Install `npm ci --include=dev --workspace @hipmi/contracts --workspace frontend` (NODE_ENV=production) | PASS | 95 dtk; express/prisma/@prisma/client/pg/helmet/pino tidak terpasang; peringatan install-script esbuild (tooling tes saja) |
| Shared contracts build | PASS | bagian dari `npm run build:frontend` |
| Production build `npm run build:frontend` (preview=true, `--max-old-space-size=1536`) | PASS | 41 dtk; puncak RAM proses node ±686 MB (sampling Windows 0,7 dtk) |
| Production start `npm run start:frontend` (PORT=3002) tanpa backend | PASS | listen `0.0.0.0:3002`, ready 756 ms |
| HTTP status | PASS | 7 halaman publik/preview 200; slug salah & path acak 404; `/api/v1/*` (GET/POST) 404 tanpa proxy |
| Header `X-Robots-Tag: noindex, nofollow, noarchive` + `/robots.txt Disallow: /` | PASS | semua respons |
| Browser QA (Edge/Playwright) 7 halaman × 1440/768/390 | PASS 21/21 | 0 console error, 0 request gagal, 0 request `/api`, badge Preview ada, meta robots noindex, font Archivo Black + DM Sans loaded, 0 gambar rusak, 0 reveal tertahan, 0 form/password input, 0 link admin, overflow-X 0 |
| Motion & interaksi | PASS | CSS entrance (page-in, photo-in, rise-in) berjalan; parallax hero −0,2→−12,9 px saat scroll; judul reveal tertangkap di tengah animasi lalu selesai; FAQ klik + keyboard; menu mobile; CTA → /register |
| Mode normal (dev :3001, tanpa flag) | PASS | form login admin ada, tanpa badge, link admin footer ada, proxy `/api/v1/health` 200 |
| Root lint / typecheck | PASS | 3 workspace |
| Root tests | PASS | frontend 14 (3 baru: flag preview, apiRequest tanpa fetch saat preview, tetap fetch saat normal), backend 21, contracts 2 |
| Temuan & perbaikan | FIXED | meta robots `/tiket` hanya `noindex` (metadata halaman menimpa layout) → `index:false, follow:false` |
| Build di Railpack/EasyPanel (Linux) | NOT_RUN | tidak ada akses/izin deploy; diverifikasi saat deploy pertama sesuai checklist DEPLOYMENT_GUIDE |

## 2026-12-06 — Claude Code: perbaikan build Linux (`lightningcss.linux-x64-gnu.node`)

| Check | Result | Evidence/limitation |
|---|---|---|
| Diagnosis lockfile lama | ROOT CAUSE | `package-lock.json` hanya memuat `lightningcss-win32-x64-msvc`, `@tailwindcss/oxide-win32-x64-msvc`, `@next/swc-win32-x64-msvc`, `@img/sharp-win32-x64`; 0 entri Linux. Tidak ada `.npmrc`. Versi: lightningcss 1.33.0, tailwindcss/@tailwindcss/* 4.3.5, next 16.5.0, sharp 0.35.6 |
| Upaya 1: `npm install --package-lock-only --os=linux --cpu=x64 --libc=glibc` | NO EFFECT | 0 entri ditambahkan |
| Upaya 2: hapus entri induk native lalu `--package-lock-only` | REJECTED | lightningcss & @tailwindcss/oxide ikut terhapus dari lockfile |
| Upaya 3: lockfile dibuat ulang dari salinan bersih tanpa `node_modules` | PASS (dipakai) | +122 paket platform (semua versi = induk); 0 versi aplikasi berubah; hanya `@eslint-community/eslint-utils` root 4.10.1→4.9.1 (dedupe ke versi yang sudah ada, ESLint-only); magic-string/json-schema-traverse/emoji-regex hanya tukar posisi hoisting |
| Windows `npm ci --include=optional` dengan lockfile baru | PASS | 725 paket; hash lockfile tidak berubah setelah install |
| Linux WSL (Ubuntu glibc 2.39, Node 24.11.1, npm 11.6.2 = versi EasyPanel) lockfile LAMA | FAIL (reproduksi) | install exit 0 tetapi 5 binary Linux absen; build exit 1 `Cannot find module '../lightningcss.linux-x64-gnu.node'` (390 dtk, Next mencoba fallback SWC) |
| Linux WSL lockfile BARU: install | PASS | lightningcss-linux-x64-gnu, @tailwindcss/oxide-linux-x64-gnu, @next/swc-linux-x64-gnu, @img/sharp-linux-x64, @img/sharp-libvips-linux-x64 terpasang |
| Linux WSL lockfile BARU: `npm run build:frontend:preview` tanpa env | PASS | 49,6 dtk, peak RSS 669 MB (`/usr/bin/time`), log `Client Review Mode: ON`, tanpa pesan telemetry |
| Linux WSL lockfile BARU: `npm run start:frontend` tanpa env | PASS | `0.0.0.0:3005` ready 607 ms; 8 halaman/robots 200 + X-Robots-Tag; `/api/v1/health` 404; badge 1; password input 0; `/_next/image` 200 image/jpeg (sharp Linux berfungsi); log start tidak lagi mencetak mode menyesatkan |
| Root lint / typecheck | PASS | |
| Root tests | PASS | frontend 19 (5 baru: tes lockfile native), backend 21, contracts 2 = 42 |
| Build di Railpack/EasyPanel | NOT_RUN | menunggu deploy owner |

### Lanjutan 2026-12-06 — deploy ulang masih gagal: deteksi libc npm

| Check | Result | Evidence/limitation |
|---|---|---|
| Analisis log EasyPanel | DIAGNOSED | lockfile baru dipakai (`/app/node_modules/next`), `Client Review Mode: ON`, tanpa pesan telemetry, tetapi binary gnu tetap absen |
| Kode npm 11.6.2 `npm-install-checks/lib/current-env.js` | ROOT CAUSE | libc dibaca dari isi `/usr/bin/ldd` lebih dulu; isi tak dikenal → `null` → paket `libc:["glibc"]` dilewati (`if (target.libc && !libc) libcOk = false`) |
| `--libc` dihormati npm 11.6.2 (WSL) | PASS | default/glibc → `lightningcss-linux-x64-gnu`; `--libc=musl` → varian musl |
| Simulasi `/usr/bin/ldd` tak dikenal (user namespace, tanpa root) — lightningcss saja | REPRO + FIX | tanpa flag: 0 varian terpasang, `Cannot find module '../lightningcss.linux-x64-gnu.node'`; `--libc=glibc`: terpasang, require OK |
| Simulasi pipeline lengkap, Install Command lama | FAIL (expected) | install exit 0, 5 binary absen; `[native-preflight]` gagal cepat 0,9 dtk dengan petunjuk `--libc=glibc` |
| Simulasi pipeline lengkap, Install Command + `--libc=glibc` | PASS | 5 binary ok; build exit 0 (`NPM_CONFIG_PRODUCTION=true`, `NODE_ENV=production` meniru Railpack), peak RSS 643 MB, 341 dtk di namespace; start: `/` 200, `/admin/login` 200, `/api/v1/health` 404, badge 1, `/_next/image` 200 |
| Root lint / typecheck / tests (Windows) | PASS | 42 tes |
| Build di Railpack/EasyPanel | NOT_RUN | menunggu deploy owner |

### Lanjutan 2026-12-06 — deploy ke-3: preflight ok, lightningcss tetap gagal

| Check | Result | Evidence/limitation |
|---|---|---|
| Log owner | DIAGNOSED | preflight: semua binary ada, glibc 2.41, ldd glibc; `next build` worker PostCSS tetap "Cannot find module" |
| Loader lightningcss | FINDING | error dlopen ditelan oleh fallback `require('../lightningcss.<plat>.node')` → pesan "Cannot find module" menyesatkan |
| Simulasi `.node` rusak (WSL, user namespace) | CONFIRMED | lightningcss: "Cannot find module"; hook `native-debug`: "file too short" + snapshot memori |
| Simulasi `libgcc_s.so.1` rusak | EXCLUDED | Node sendiri gagal start ("error while loading shared libraries"), jadi tidak mungkin di container yang Node-nya berjalan |
| Kebutuhan glibc binary | EXCLUDED | `objdump`: maks GLIBC_2.14; deps libgcc_s/librt/libpthread/libm/libdl/libc |
| Preflight baru (WSL normal) | PASS | memuat 3 binary wajib di proses & via PATH node; mencetak memori/overcommit/cgroup |
| Build penuh dengan hook (WSL) | PASS | exit 0, 27,7 dtk, peak RSS 666 MB; hook aktif di 14 proses termasuk worker `transforms_postcss` Turbopack |
| Windows lint / typecheck / tes frontend | PASS | 19 tes frontend |
| Penyebab final di EasyPanel | PENDING | butuh baris `[native-preflight]`/`[native-debug]` dari deploy berikutnya |
