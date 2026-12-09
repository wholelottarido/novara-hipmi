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

## 2026-12-06 — Claude Code: akun dua password (ADMIN/DEVELOPER per sesi) + halaman Metode pembayaran

| Check | Result | Evidence/limitation |
|---|---|---|
| Migration `20261206124752_admin_session_role` (kolom `AdminSession.role`, backfill least-privilege) | PASS | dev: 5 sesi lama → ADMIN; test DB: migrate deploy |
| Provisioning `admin@dev.com` (DEVELOPER + DeveloperCredential, flag password lemah lokal) | PASS | 2 hash scrypt, tanpa plaintext |
| Backend unit/HTTP (in-memory) | PASS | password biasa → sesi ADMIN, password developer → sesi DEVELOPER; password developer ditolak untuk akun non-DEVELOPER; `/session` melaporkan role sesi; `/admin/settings/payment` 401/403+audit/200 |
| Backend integration (PostgreSQL test DB) | PASS | `AdminSession.role` ADMIN vs DEVELOPER tersimpan; `PrismaPaymentSettingsReader` membaca event/pengaturan nyata (data tes dibersihkan) |
| Frontend unit `admin-nav` | PASS | ADMIN tanpa menu Metode pembayaran; DEVELOPER dengan menu |
| E2E browser (Edge, backend + DB lokal) | PASS | password salah → pesan generik; sesi ADMIN → menu tanpa Metode pembayaran, URL langsung "Akses ditolak", API langsung 403; sesi DEVELOPER → menu + Metode pembayaran, data asli (Transfer manual aktif, Midtrans belum siap, pending 0/0); 0 console error; overflow 0 di 1280 & 390 |
| Audit DB | PASS | `ADMIN_LOGIN_SUCCEEDED {sessionRole, accountRole}`, `AUTHZ_DENIED GET /api/v1/admin/settings/payment/`, `ADMIN_LOGIN_FAILED` |
| Root lint / typecheck / backend build | PASS | |
| Root tests | PASS | frontend 21, backend 27, contracts 2 = 50 |
| Ganti metode pembayaran (step-up re-auth) | NOT_STARTED | F10-T01/T02; UI "coming soon" tanpa tombol palsu |

## 2026-12-06 — Claude Code: database development VPS (SSH tunnel) + guard + uji end-to-end

| Check | Result | Evidence/limitation |
|---|---|---|
| Resolusi env | INFO | `DATABASE_URL` → `novara_dev@127.0.0.1:15432/novara_hipmi_dev` (baris terakhir dari dua baris di `.env`); `TEST_DATABASE_URL` → Laragon `hipmi_padel_test` |
| Unit allowlist `database-target.test.ts` | PASS | 8 tes: local/VPS dev diterima, test hanya local-test, production ditolak (termasuk via tunnel), non-loopback/user/port asing ditolak, password tidak bocor, klasifikasi perintah Prisma |
| Guard nyata | PASS | `prisma generate` lulus; `prisma db execute` (SELECT 1) ke VPS dev ditolak sebelum koneksi; prisma/seed/admin:create ke nama DB production (port 1) ditolak; admin:create ke DB test ditolak |
| `npm run db:status` (VPS dev) | PASS | "2 migrations found … Database schema is up to date!"; PostgreSQL 18.7; 22 tabel |
| `npm run db:generate` | PASS | Prisma Client 7.10.1 |
| Seed development 2× (VPS dev) | PASS | run 1: event DRAFT + 2 kategori nonaktif (0/0) + MANUAL dibuat; run 2: "sudah ada (tidak diubah)", tanpa duplikasi |
| Backend dev start | PASS | log `Database: novara_dev@127.0.0.1:15432/novara_hipmi_dev (vps-dev-tunnel)` |
| `npm run smoke:auth` (backend + VPS dev) | PASS 15/15 | health; password salah 401; origin asing 403; login ADMIN; session no-store; ADMIN→payment 403; logout tanpa CSRF 403; logout 204; session setelah logout 401; akun DEVELOPER+password biasa → ADMIN; →payment 403; password developer → DEVELOPER; →payment 200 (data DB); audit FAILED/SUCCEEDED/AUTHZ_DENIED/LOGOUT tanpa email/password; `AdminSession.role` ADMIN,DEVELOPER. Akun sementara dihapus; audit dipertahankan |
| E2E browser (frontend lokal + backend + VPS dev) | PASS | ADMIN: menu tanpa Metode pembayaran, URL langsung "Akses ditolak", logout dialog; DEVELOPER+password biasa → Admin; DEVELOPER+password developer → halaman pembayaran menampilkan event demo VPS, Transfer manual aktif; 0 console error; overflow 0 (1280 & 390) |
| Kebersihan VPS dev setelah uji | PASS | AdminUser 0, sesi 0, akun smoke 0, AuditLog 12 (dipertahankan) |
| Root lint / typecheck / backend build | PASS | |
| Root tests | PASS | frontend 21, backend 35 (termasuk integration ke `hipmi_padel_test`), contracts 2 = 58 |
| Temuan & perbaikan | FIXED | tes "expired session cookie" bergantung jam dinding (jam palsu tetap 05:00Z; cookie jar supertest membuang cookie setelah 13:00 UTC) → jam palsu kini mulai dari waktu nyata |
| Akun admin/developer dengan password privat owner | NOT_RUN | menunggu owner menjalankan `admin:create` interaktif |

## 2026-12-06 — Claude Code: insiden login 500, kepatuhan AGENT_ACCESS.md, inventaris akses

| Check | Result | Evidence/limitation |
|---|---|---|
| Diagnosis login 500 (owner) | ROOT CAUSE | SSH tunnel 127.0.0.1:15432 tertutup → Prisma P1001 DatabaseNotReachable. Akun `admin@dev.com` juga hanya ada di Laragon lokal, bukan di VPS dev |
| Error DB tak terjangkau → 503 | PASS | tes baru `http-middleware`: P1001 → 503 `DATABASE_UNAVAILABLE`, Retry-After 30, tanpa host/port |
| Tampilan error login baru | PASS | satu baris teks inline di atas tombol (tanpa kotak/ikon/judul), kedua field `aria-invalid`, fokus ke password, hilang saat mengetik; 1280 & 390 |
| Preflight identitas (`current_database`, `current_user`) | PASS | unit: cocok lolos, DB/role lain atau kosong ditolak; nyata: seed ke Laragon dev mencetak `hipmi_padel_dev / hipmi_dev` |
| Minimum password per target | PASS | unit: VPS dev 12, lokal 4 |
| Root tests | PASS | frontend 21, backend 39, contracts 2 = 62 |
| Inventaris akses | INFO | tunnel 15432 DOWN; Laragon 5433 UP; backend :4000 & frontend :3001 UP; preview publik 200 + noindex; GitHub origin sinkron (`main` = 13f690d); alias SSH `novara-vps-agent` dan key agent BELUM ADA |

### 2026-12-06 — Cek ulang setelah owner membuka tunnel

| Check | Result | Evidence |
|---|---|---|
| Tunnel 127.0.0.1:15432 | PASS | port terbuka |
| `prisma migrate status` (VPS dev) | PASS | 2 migrasi (`init`, `admin_session_role`), "Database schema is up to date" |
| Preflight identitas (read-only) | PASS | `novara_dev@novara_hipmi_dev` (vps-dev-tunnel) |
| Isi data (read-only) | INFO | AdminUser = 0 akun; event 1; payment settings 1 |
| Login `admin@dev.com` via backend | PASS (perilaku benar) | 401 `INVALID_CREDENTIALS` (bukan 500) — akun belum ada di VPS dev |

### 2026-12-06 — Keputusan owner: minimum password 4 di semua target dev; akun dev di VPS dev

| Check | Result | Evidence |
|---|---|---|
| `minimumPasswordLength` = 4 untuk local & VPS dev | PASS | `tests/database-target.test.ts` 11/11; eslint bersih |
| `admin:create` ke VPS dev (izin tulis owner) | PASS | preflight `novara_dev@novara_hipmi_dev`; akun DEVELOPER `admin@dev.com` + password developer dibuat |
| Login password akun → sesi ADMIN | PASS | 200, role ADMIN; `/admin/settings/payment` → 403 |
| Login password developer → sesi DEVELOPER | PASS | 200, role DEVELOPER; `/admin/settings/payment` → 200 |

### 2026-12-06 — SSH tunnel otomatis (`scripts/ensure-db-tunnel.ps1`)

| Check | Result | Evidence |
|---|---|---|
| Uji manual owner `ssh -N -T novara-db` + DBeaver | PASS | Connected (setelah perbaikan `authorized_keys` yang awalnya hanya prefix) |
| Helper saat listener manual owner aktif | PASS | `existing` (listener ssh.exe `novara-db` diakui; tidak dimatikan) |
| Helper tanpa listener | PASS | `started`, lalu `existing` |
| Tunnel bertahan setelah pemanggil selesai | PASS | `prisma migrate status` di perintah terpisah: novara_hipmi_dev, 2 migrasi, up to date |
| Backend ke DB via tunnel | PASS | login akun fiktif → 401 (bukan 503) |
| Helper dari Git Bash | BLOCKED (policy) | `RemoteSigned`: "not digitally signed"; tidak di-bypass |

## 2026-12-06 — F10-T01 Developer step-up re-auth

| Check | Result | Evidence |
|---|---|---|
| `tests/step-up.test.ts` (unit + HTTP) | PASS | 10/10: grant 5 menit & hanya hash tersimpan; password salah / akun tanpa credential ditolak; replay ditolak; kedaluwarsa ditolak; grant hilang/akun lain/IP lain/grant lama (superseded) ditolak; HTTP: 200 no-store + audit tanpa secret; 401 + audit; rate limit 429 + Retry-After + audit; anonim 401, sesi ADMIN 403 (juga akun DEVELOPER via password biasa), tanpa CSRF 403, origin asing 403; payload invalid 422 |
| `tests/prisma-auth.integration.test.ts` (PostgreSQL `hipmi_padel_test`) | PASS | 4/4; grant tersimpan hash, grant lama dihanguskan, 5 konsumsi paralel → tepat 1 berhasil |
| Root `npm run lint` / `npm run typecheck` | PASS | exit 0 |
| Root `npm test` | PASS | frontend 21, backend 50 |
| Uji langsung backend dev → VPS dev (tunnel via helper `existing`) | PASS | login developer → reauth salah 401, benar 200 (`payment-mode:change`, kedaluwarsa +5 menit); sesi ADMIN → 403. DB (read-only): grant `hash64=true`, audit `STEP_UP_FAILED`, `STEP_UP_GRANTED`, tanpa password |
| UI dialog konfirmasi password | NOT_STARTED | dikerjakan bersama tombol simpan di F10-T02 |

## 2026-12-06 — F10-T02 Payment mode settings

| Check | Result | Evidence |
|---|---|---|
| `tests/payment-mode-http.test.ts` | PASS | 4/4: header grant + IP hash diteruskan, 200 no-store; GET `changeAvailable: true`; anonim 401, sesi ADMIN (akun DEVELOPER via password biasa) 403, tanpa CSRF 403, alasan pendek/mode invalid 422 sebelum writer; error writer → 403/409 + audit `PAYMENT_MODE_CHANGE_REJECTED` tanpa token |
| Integrasi PostgreSQL `hipmi_padel_test` | PASS | tanpa grant ditolak; versi salah → VERSION_CONFLICT dan grant tetap bisa dipakai (rollback); sukses v1→v2 + audit old/new/reason; replay ditolak; registrasi `modeSnapshot` & attempt MANUAL PENDING_VERIFICATION tidak berubah; 3 simpan paralel dengan satu grant → 1 berhasil (versi 3); Midtrans belum siap → MIDTRANS_NOT_READY; mode sama → MODE_UNCHANGED |
| Root lint / typecheck / test | PASS | exit 0; frontend 21, backend 55 (Vitest dijalankan via PowerShell; dari Git Bash gagal karena cwd `c:` huruf kecil — masalah lama) |
| Browser (Edge/Playwright) — backend nyata ke VPS dev | PASS | login developer → halaman tampil, Manual terpilih, Midtrans terkunci (merchant belum siap); screenshot 1280 & 390 |
| Browser — API di-mock di level browser | PASS | pilih Midtrans → alasan kosong ditolak → isi alasan → dialog → password salah tampil "Password developer salah." → benar → PATCH body `{activeMode, expectedVersion, reason}` + header `x-step-up-token` → dialog tertutup, notifikasi sukses, data dimuat ulang; mobile 360 tombol bertumpuk penuh |
| Perubahan mode nyata di VPS dev | NOT RUN | `midtransReady=false`; sengaja tidak diubah agar status kesiapan tidak dipalsukan |
| Insiden | INFO | dev server frontend (Turbopack) berhenti "memory allocation failed"; dijalankan ulang, backend tidak terdampak |

## 2026-12-06 — F09-T02 Guest list

| Check | Result | Evidence |
|---|---|---|
| `tests/guests.test.ts` (HTTP, repo memori) | PASS | 4/4: anonim 401; ADMIN tambah tamu (kode otomatis `TAMU-XXXXXX` / kode custom dinormalisasi), duplikat 409 + fieldErrors; no-store; audit tanpa nama; validasi 422, tanpa CSRF 403, SCANNER tidak bisa tambah (403) tapi bisa lihat; check-in wajib catatan identitas, ulang → 409 dengan waktu asli + audit duplikat; filter/cari; 404 tamu tidak ada; 422 id invalid; tanpa event → EVENT_NOT_CONFIGURED |
| Integrasi PostgreSQL `hipmi_padel_test` | PASS | kode unik per event; 5 check-in paralel → 1 `checked-in`, 4 `already`, 1 baris `GuestAttendance`; filter pending & totals benar; pencarian kode |
| Root lint / typecheck / test | PASS | frontend 22 (+ nav guest list), backend 60 |
| Browser Edge — backend dev → VPS dev, sesi ADMIN (password akun biasa) | PASS | menu Guest list aktif; tambah tamu demo; kode duplikat DEMO-02 ditolak inline; check-in: catatan kosong ditolak, chip isi cepat, baris & statistik langsung "Hadir" (respons ~1,4 s lewat tunnel), notifikasi; filter Belum hadir kosong → "Semua tamu sudah hadir"; 1280 & 360 tanpa overflow horizontal |
| API nyata check-in ganda | PASS | `409 ALREADY_CHECKED_IN` + waktu check-in asli |
| Data yang ditulis ke VPS dev | INFO | 3 tamu berlabel "(demo)" (Tamu Demo Satu/Dua/Tiga, delegasi "Data uji — bukan tamu sungguhan"), ketiganya check-in. Dibiarkan sebagai contoh; hapus manual bila tidak diperlukan (DELETE di dev butuh persetujuan owner) |
| Latensi | INFO | `GET /admin/guests` ~0,7–0,95 s lewat tunnel SSH (DB di VPS); UI menampilkan "Memperbarui…" dan menerapkan hasil check-in langsung |

## 2026-12-06 — F08-T03 Pengaturan acara/kategori + F05-T01 kartu landing dari DB

| Check | Result | Evidence |
|---|---|---|
| `tests/event-settings.test.ts` | PASS | 7/7: `computeAvailability` (upcoming/open/full/closed, used>quota), `benefitKey`; publik DRAFT → `published:false` + cache 15 s, PUBLISHED → harga/kuota/state tanpa id; admin: anonim 401, SCANNER 403, ADMIN 200 no-store; validasi 422 (harga negatif/pecahan, kuota string, judul kosong, teamSize 1, benefit 1 huruf), tanpa CSRF 403; audit old/new; ganti status + audit; status invalid 422 |
| Integrasi PostgreSQL `hipmi_padel_test` | PASS | slot terisi = CONFIRMED+NEEDS_REVIEW+PENDING belum kedaluwarsa (PENDING kedaluwarsa & CANCELLED tidak dihitung); kuota < terisi → QUOTA_BELOW_USED; editor usang → VERSION_CONFLICT; benefit dihapus → nonaktif; publikasi → Tournament `open` sisa 1, Fun Match `closed`; buka kategori harga 0 saat published → CATEGORY_INCOMPLETE; slot terakhir terisi → `full`; publikasi tanpa kategori dibuka → NOTHING_TO_PUBLISH |
| Root lint / typecheck / test | PASS | frontend 23 (+ nav SCANNER), backend 68 |
| Browser Edge — backend dev → VPS dev, sesi ADMIN | PASS | publikasi tanpa kategori dibuka ditolak; isi kedua kategori (data berlabel "Data uji"/"(contoh)") → publikasi → landing: "Pendaftaran dibuka", Rp 350.000 / Rp 150.000, kuota & sisa slot, benefit, "Nama 2 anggota tim", CTA "Daftar …"; tutup Fun Match → label admin "Pendaftaran ditutup", landing langsung "Pendaftaran ditutup" + CTA nonaktif, `/register/fun-match` "Pendaftaran ditutup"; kembalikan ke draft + kosongkan nilai → landing TBA/"Coming soon" |
| Temuan & perbaikan | FIXED | cache landing 15 s (stale-while-revalidate) menampilkan status lama satu kunjungan → diganti `no-store`; editor remount setelah simpan menghilangkan fokus keyboard → sinkron di tempat |
| Data VPS dev setelah uji | INFO | kembali DRAFT, kedua kategori harga 0 / kuota 0 / nonaktif / tanpa deskripsi & benefit aktif; `teamSize` Tournament kini 2 (sebelumnya kosong); audit `CATEGORY_UPDATED`/`EVENT_STATUS_CHANGED` uji tetap tersimpan |
| `next build` | NOT RUN | dev server aktif memakai `.next`; landing kini dinamis (fetch `no-store`) di mode normal, tetap statis di Client Review Mode — perlu diverifikasi pada build berikutnya |

## 2026-12-07 — F05-T02/T03/T04 Formulir pendaftaran, reservasi atomik, akses status privat

| Check | Result | Evidence |
|---|---|---|
| `tests/registrations.integration.test.ts` (PostgreSQL `hipmi_padel_test`) | PASS | 6/6: snapshot harga/mode server (field harga palsu diabaikan), hanya hash token tersimpan, anggota tim berurutan, attempt MANUAL PENDING_PAYMENT, hold 24 jam; kirim ganda → registrasi & token sama, key dipakai data lain → IDEMPOTENCY_MISMATCH; **slot terakhir: 6 permintaan paralel → 1 berhasil, 5 CATEGORY_FULL**; hold kedaluwarsa & CANCELLED melepas slot, status tampil EXPIRED; tolak kategori ditutup, jumlah pemain salah, lewat `registrationCloseAt`, sebelum `registrationOpenAt`, DRAFT, mode MIDTRANS (503) tanpa membuat baris; HTTP: cookie HttpOnly SameSite=Strict, `/me`, perangkat lain tanpa tautan 401, token salah 401, tautan benar 200, hapus akses 204, consent false 422, origin asing 403 |
| `tests/event-settings.test.ts` | PASS | + periode pendaftaran (upcoming/closed/open) |
| Vitest backend | INFO | `fileParallelism: false` (file integrasi berbagi DB test & aturan "acara terbaru") |
| Root lint / typecheck / test | PASS | frontend 23, backend 75 |
| Browser Edge — backend dev → VPS dev | PASS | 390: landing "Daftar Mini Tournament" → formulir; kirim kosong → 7 error + fokus ke kolom pertama yang salah; review (fokus ke judul langkah), consent wajib; sukses: REG-…, Rp 350.000, batas bayar, metode, tautan pribadi (token 43 karakter) + salin; `/tiket` via cookie; kuota 1 → kartu & `/register/tournament` "Slot penuh". 1280: Fun Match sukses Rp 175.000; perangkat lain tanpa akses → penjelasan; buka tautan → status, URL bersih `/tiket`; reload tetap (cookie); "Hapus akses" bertahan setelah reload; tautan palsu → "Tautan tidak valid"; tanpa overflow horizontal 390 |
| API nyata kirim ganda | PASS | 201 lalu 200 dengan `publicRef` & token sama; `priceIdr: 1` diabaikan (175.000); key sama + email lain → 409 IDEMPOTENCY_MISMATCH |
| Bug ditemukan & diperbaiki | FIXED | `/tiket`: Strict Mode menjalankan efek dua kali → token sudah dihapus dari URL sebelum pertukaran selesai → kini pertukaran dijalankan sekali (ref); tautan dibuka saat `/tiket` sudah terbuka hanya mengubah hash → kini ditangani `hashchange`; legend "Pemain" tertimpa hint → diperbaiki |
| Data di VPS dev setelah uji | INFO | acara kembali DRAFT, kategori nonaktif harga 0; kuota = slot yang masih ditahan (Tournament 1, Fun Match 3). Tertinggal 4 registrasi uji PENDING (nama "Uji …", email `@example.test`), reservasi berakhir ±8 Des 2026 00.15–00.20 WIB; tidak dihapus (DELETE butuh persetujuan owner) |
| Belum | NOT_STARTED | email konfirmasi/tautan (F07-T03 outbox) — peserta harus menyimpan tautan; instruksi rekening & unggah bukti (F06-T01/T02); job pelepasan reservasi (saat ini dihitung saat dibaca); `next build` |

## 2026-12-07 (sesi 2) — Hapus tamu + F06 pembayaran manual (rekening, unggah bukti, verifikasi admin)

| Check | Result | Evidence |
|---|---|---|
| `tests/payments.integration.test.ts` (PostgreSQL test) | PASS | 4/4: hanya PNG/JPEG/PDF asli (teks & PDF berlabel PNG ditolak, tidak ada file tersimpan), nama file disanitasi, versi bukti + SUPERSEDED, slot ditahan; tanpa rekening valid / kedaluwarsa / token salah ditolak; tolak → hold ulang + alasan terlihat peserta → unggah ulang → **3 persetujuan paralel → 1 berhasil, 2 ALREADY_DECIDED**; bukti lama → PROOF_OUTDATED; outbox REJECTED+APPROVED; unggah setelah lunas → ALREADY_PAID; referensi mutasi sama untuk pembayaran lain → BANK_REFERENCE_USED; antrean & hitungan; HTTP: unggah via cookie 201, tipe salah 422, >5 MB 413, tanpa cookie 401, admin list/file (bytes identik, nosniff, no-store), peserta tidak bisa buka file (401), alasan pendek 422, approve → peserta CONFIRMED |
| Hapus tamu | PASS | HTTP: SCANNER 403, tanpa CSRF 403, hapus 200 + audit tanpa nama, sudah check-in 409, hapus ulang 404; integrasi: check-in tetap, lainnya terhapus |
| PUT /bank (HTTP) | PASS | ADMIN 403, nomor rekening invalid 422, header step-up diteruskan, penolakan diaudit |
| Root lint / typecheck / test | PASS | frontend 23, backend 81 |
| Browser Edge — VPS dev (sesi DEVELOPER) | PASS | rekening kosong → "Belum diisi"; validasi 3 error; password developer salah ditolak; benar → rekening tersimpan (data demo) |
| Browser — peserta 390 + admin 1280 | PASS | instruksi transfer + salin nomor (tanpa spasi); file palsu `.png` ditolak server; unggah PNG → "sedang diverifikasi"; admin: antrean 1, gambar bukti termuat 480×300, alasan wajib, tolak; peserta melihat alasan → unggah PDF (v2); admin: riwayat v1/v2, referensi mutasi, setujui → tab Disetujui; peserta "Terkonfirmasi", bagian pembayaran hilang; tanpa overflow 390 |
| Browser — hapus tamu | PASS | tamu sudah check-in tanpa tombol hapus; tambah "Tamu Salah Input (demo)" → hapus via dialog → hilang |
| Insiden data dev | FIXED | skrip uji sempat menimpa pengaturan Fun Match milik owner (Rp150.000/kuota 20 → Rp175.000/40 "Data uji"); dipulihkan persis dari audit log. Rekening demo dikosongkan kembali (audit pemulihan, versi 2→3). Tersisa: registrasi uji `REG-7U4BKY23` (Fun Match, snapshot Rp175.000, CONFIRMED, 2 bukti) |
| `next build` | NOT RUN | dev server aktif memakai `.next` |

## 2026-12-07 (sesi 2b) — Keputusan owner: hapus tamu hadir, batalkan persetujuan, QRIS

| Check | Result | Evidence |
|---|---|---|
| Hapus tamu sudah check-in | PASS | HTTP: tamu hadir terhapus 200, audit menyimpan `checkedInAt/checkedInBy` tanpa nama; integrasi: attendance ikut terhapus. Owner juga memakai fitur ini di VPS dev (4 tamu dihapus 10.25 WIB) |
| Batalkan persetujuan | PASS | integrasi: PAID → REJECTED, registrasi PENDING + hold baru, bukti REJECTED "Persetujuan dibatalkan: …", referensi mutasi dilepas lalu dipakai lagi, audit 1 baris, pembatalan kedua → NOT_APPROVED, peserta unggah ulang → setujui lagi → CONFIRMED. Owner memakai di VPS dev (10.20 WIB, "dana ternyata belum masuk") |
| QRIS (integrasi) | PASS | tanpa saluran → peserta tidak bisa unggah; QRIS palsu/PDF → QRIS_TYPE_INVALID; tanpa grant → STEP_UP_REQUIRED; QRIS saja → peserta bisa unggah; simpan rekening mempertahankan QRIS; ganti QRIS mempertahankan rekening + file lama terhapus; hapus QRIS → rekening tetap, file hilang; hapus lagi → QRIS_NOT_SET; 3 audit |
| Root lint / typecheck / test | PASS | frontend 23, backend 83 |
| Browser — developer QRIS (1280) | PASS | validasi 2 error; unggah gambar uji + nama merchant "(demo)" → konfirmasi password → pratinjau 370×370 tampil |
| Browser — peserta (390) | PASS | tanpa saluran: "Instruksi pembayaran sedang disiapkan"; QRIS saja: kartu QRIS (tanpa tab), gambar termuat, unggah bukti OK; rekening+QRIS: tab "Transfer bank / QRIS" (default bank), klik & ArrowLeft berfungsi; gambar QRIS tanpa cookie → 404; tanpa overflow |
| Data VPS dev setelah uji | INFO | dikembalikan: rekening & QRIS kosong (QRIS dihapus via API, rekening demo via skrip + audit), file QRIS uji terhapus. Registrasi uji `REG-P3V5626G` (Fun Match) — buktinya ditolak "Data uji agent (QRIS) — abaikan" agar antrean owner bersih |
| `next build` | NOT RUN | dev server aktif |

## 2026-12-07 (sesi 2c) — Langkah pembayaran di formulir pendaftaran (OWN-1207-9)

| Check | Result | Evidence |
|---|---|---|
| Browser Edge, formulir nyata (acara dari VPS dev) + API pendaftaran/status/unggah di-mock di browser (tanpa menulis DB) | PASS | langkah "Data · Periksa · Bayar · Selesai"; setelah kirim → langkah Bayar (fokus ke judul) berisi ringkasan, bagian Pembayaran, tautan pribadi; 390 rekening+QRIS: tab tampil, QRIS termuat, unggah → langkah Selesai "Bukti pembayaran terkirim." (fokus); 1280 rekening saja: tanpa tab, unggah → Selesai; 360 tanpa saluran: "Instruksi pembayaran sedang disiapkan", tanpa unggah; tanpa overflow horizontal |
| lint / typecheck / tes frontend | PASS | exit 0; frontend 23 (backend tidak berubah; 83 lulus di sesi 2b) |

## 2026-12-07 (sesi 2d) — Tiket QR (F07-T01/T02) + Tiket saya dengan nomor pendaftaran (OWN-1207-10)

| Check | Result | Evidence |
|---|---|---|
| Integrasi (PostgreSQL test) | PASS | persetujuan menerbitkan tepat 1 tiket; payload `HPT1.` + 43 karakter; DB hanya hash + ciphertext (token tidak tersimpan polos), tanpa email di view; outbox TICKET_DELIVERY; pembatalan → tiket REVOKED + QR tidak tersedia; setuju ulang → token baru, tetap 1 baris; lookup nomor+email benar → token sama, email/nomor salah → null; HTTP: `/me/ticket` 200 no-store setelah lunas, 404 sebelum; lookup email salah 401 LOOKUP_FAILED, nomor huruf kecil tanpa `REG-` + email huruf besar → 200 + cookie; format salah 422; 5 tebakan email untuk satu nomor → 429 |
| Root lint / typecheck / test | PASS | frontend 23 (termasuk tes lockfile natives), backend 84 |
| Dependensi baru | INFO | `qrcode@1.5.4` + `@types/qrcode@1.5.5` (dev). `npm install` gagal (bug npm arborist "reading 'location'" karena lockfile all-platform); dipasang via `--package-lock-only` lalu `npm install`. Lockfile: hanya penambahan (19 paket), tidak ada yang dihapus, 10 binary Linux tetap; 10 paket util pindah dev→prod (dependensi yargs dari qrcode) |
| API nyata VPS dev (registrasi uji REG-P3V5626G) | PASS | email salah 401; nomor `p3v5626g` + email huruf besar → 200 PENDING, `ticket: null`; `/me` via cookie 200; `/me/ticket` 404 TICKET_NOT_AVAILABLE |
| Browser (respons tiket di-mock, tanpa menulis DB) 390/1280 | PASS | form "Cek pendaftaran & tiket": 2 error saat kosong, input otomatis huruf besar, ketidakcocokan menampilkan pesan generik; sukses → kartu tiket di atas rincian; tombol Unduh QR (`tiket-REG-….png`) & Cetak; mode cetak hanya menampilkan tiket; tanpa overflow |
| QR benar-benar terbaca | PASS | OpenCV `QRCodeDetector` membaca QR hasil render 390 & 1280 → sama persis dengan payload |

## 2026-12-07 (sesi 2e) — F07-T03 pengirim email outbox

| Check | Result | Evidence |
|---|---|---|
| `tests/email-transport.test.ts` | PASS | pratinjau file + gambar inline jadi data URI; allowlist (case-insensitive) mengirim sungguhan hanya ke alamat terdaftar; production menolak dev_outbox & SMTP tanpa kredensial, development jatuh ke pratinjau; deskripsi log tanpa user/password; galat disamarkan `[email]` |
| Integrasi worker (PostgreSQL test) | PASS | dua worker paralel → konfirmasi pendaftaran terkirim 1×, tautan berisi token privat; penolakan yang sudah tidak berlaku → CANCELLED; kegagalan sementara → QUEUED attempts 1 + jadwal ulang; jatuh tempo → tiket terkirim dengan lampiran PNG `cid:ticket-qr`; alasan berisi `<script>` di-escape; percobaan ke-6 gagal → FAILED |
| Root lint / typecheck / test | PASS | frontend 23, backend 89 |
| Dependensi baru backend | INFO | `nodemailer@6.10.1`, `qrcode@1.5.4`, dev `@types/nodemailer`, `@types/qrcode`; lockfile via `--package-lock-only` (bug npm), lalu `npm install` root; tidak ada paket terhapus, 10 binary Linux tetap |
| Dev server (VPS dev, mode pratinjau) | PASS | log "Email: pratinjau lokal"; antrean lama diproses jadi file pratinjau (tidak ada email terkirim) |
| Visual email (Edge, 600 & 375) | PASS | desain baru menyerupai situs; QR termuat 480×480; tata letak mobile rapi |
| Kirim SMTP sungguhan (Gmail owner, App Password di `.env` privat) | PASS (server) | backend dimuat ulang → log "SMTP smtp.gmail.com hanya untuk 1 alamat allowlist"; 2 email uji subjek "[UJI]" (tiket QR + bukti ditolak, dirender dari data dev tanpa menulis DB) diterima server SMTP Gmail (3,6 s & 2,4 s). Tampilan di kotak masuk menunggu konfirmasi owner |

## 2026-12-07 (sesi 2f) — Undangan tamu QR via email (OWN-1207-11)

| Check | Result | Evidence |
|---|---|---|
| Migrasi aditif | PASS | dibuat via `prisma migrate diff` dari Laragon lokal (+CHECK constraint); diterapkan ke lokal dev, test, dan **VPS dev** (persetujuan owner) → "Database schema is up to date"; `prisma generate` |
| Integrasi (PostgreSQL test) | PASS | tamu + email → token hash/terenkripsi + outbox GUEST_INVITATION; worker → email ke tamu dengan lampiran `cid:guest-qr`, nama di-escape, status SENT; kirim ulang alamat sama → QR sama, klik ganda saat antre → tidak dobel; alamat baru → antrean lama CANCELLED + QR baru; CHECK menolak baris outbox tanpa penerima; hapus tamu → outbox ikut terhapus |
| HTTP (guests.test) | PASS | email invalid 422; email dinormalisasi; kirim ulang 200 (masih antre) / 202 (alamat baru); audit tanpa alamat; tanpa email 422; SCANNER 403; tamu hadir 409 |
| Root lint / typecheck / test | PASS | frontend 23, backend 91 (satu run sempat gagal "Deriving bits failed" = scrypt kehabisan memori saat RAM bebas 0,5 GB; diulang → 91/91) |
| Browser VPS dev (1280/360) | PASS | form tambah tamu punya kolom email (invalid ditolak); status "Undangan dijadwalkan" → "Undangan terkirim"; tombol amplop membuka dialog kirim ulang; tanpa overflow 360 |
| Kirim nyata | PASS | alamat uji yang diketik agent tidak cocok dengan allowlist `.env` (owner memakai alamat berbeda 21 karakter) → hanya pratinjau (pengaman bekerja); UI kini menandai "Pratinjau saja (tidak terkirim)". Kirim ulang ke alamat allowlist → `SENT`, `previewOnly: false` (lewat Gmail) |
| Temuan lingkungan | INFO | dua proses `tsx watch` backend berjalan bersamaan (PID 209740 dari agent 09.35, PID 253936 sejak 09.42 asal tidak diketahui) → `EADDRINUSE` saat reload & memori tinggi; tidak dimatikan agent |
| Data VPS dev | INFO | tamu uji "Tamu Uji Undangan (demo)" (TAMU-8Z7B8W) ditinggalkan untuk dicoba owner |

## 2026-12-07 (sesi 2g) — Scanner check-in (F09-T01) + Peserta (F08-T02)

| Check | Result | Evidence |
|---|---|---|
| Integrasi `tests/check-in.integration.test.ts` (PostgreSQL test) | PASS 6/6 | parsing kode; 4 confirm bersamaan → tepat 1 kehadiran, sisanya ALREADY_CHECKED_IN (petugas asli); tiket yang sudah hadir tidak bisa dibatalkan persetujuannya; QR dibatalkan → TICKET_REVOKED; belum bayar → NOT_PAID; kode acak → NOT_FOUND; nomor diketik wajib catatan identitas; QR lama setelah check-in manual → ALREADY; tamu via QR/kode → wajib catatan, sekali hadir; Peserta: stage, filter, statistik/kuota, cari nama pemain, detail, kirim ulang tidak dobel; HTTP: tanpa sesi 401, SCANNER scan/confirm 200/201/409/404 + 3 audit, SCANNER ke Peserta 403, ADMIN list/detail/404/422/kirim ulang |
| Backend typecheck / lint / test | PASS | `tsc --noEmit` (src+tests), `eslint src tests`, vitest 14 file / 97 tes |
| Frontend typecheck / lint / test | PASS | `tsc --noEmit`, `eslint src tests`, vitest 24 tes (tambah tes menu Scanner/Peserta) |
| Browser VPS dev (Edge, 1280/390/360) | PASS | Peserta: statistik 9/0/1/0, bar kuota, filter Lunas = 1, dialog detail; Scanner: lookup REG-7U4BKY23 → "Belum lunas", kode acak → "Kode tidak dikenal", tamu uji → kartu "Siap check-in" + validasi catatan kosong (dibatalkan, tidak dicatat); tanpa overflow 360/390; tanpa error konsol |
| Kamera nyata | NOT VERIFIED | tidak ada kamera/QR fisik di sesi agent; jalur decode (BarcodeDetector/jsQR) belum diuji dengan perangkat. Perlu uji owner di HP lewat HTTPS/localhost |
| `next build` | NOT RUN | dev server memakai `.next` |
| Balik kamera (tambahan) | PARTIAL | Edge kamera palsu 360 px: kamera menyala, "Mencari QR…", matikan kamera melepas stream, tanpa overflow/error; tombol balik tidak tampil karena perangkat uji hanya punya 1 kamera (sesuai desain) — perpindahan depan/belakang belum diuji di HP nyata |

## 2026-12-07 (sesi 2h) — Menu admin Tiket + balik kamera scanner

| Check | Result | Evidence |
|---|---|---|
| Integrasi tiket (PostgreSQL test) | PASS 2/2 | status email SENT/PREVIEW/FAILED + statistik (pratinjau tidak dihitung terkirim); filter belum terkirim & cari; terbit ulang → QR baru, QR lama NOT_FOUND di scanner, QR baru READY, email antre dibatalkan + 1 TICKET_DELIVERY, tetap 1 tiket; setelah check-in → ditolak dan tidak dihitung belum terkirim; tiket dibatalkan → resend/reissue ditolak; HTTP: SCANNER 403, alasan pendek 422, audit `TICKET_REISSUED`, resend saat antre `queued:false`, ID asing 404 |
| Backend / frontend | PASS | backend 14 file / 99 tes, frontend 24 tes; tsc + eslint bersih |
| Browser VPS dev (1280/390) | PASS | 1 tiket (REG-Q7HAGVQR, sudah check-in oleh owner): "Pratinjau lokal" + "Hadir", tombol Terbitkan ulang tersembunyi, tidak ada peringatan; filter Belum terkirim kosong; tanpa overflow/error. Kirim ulang/terbit ulang tidak dijalankan di VPS dev (akan mengirim email sungguhan ke data owner) |
| Balik kamera | PARTIAL | kamera palsu Edge: nyala/mati benar; tombol balik tidak tampil karena hanya 1 kamera — perlu uji di HP |

## 2026-12-07 (sesi 2i) — Ringkasan admin (F08-T01)

| Check | Result | Evidence |
|---|---|---|
| Integrasi dashboard (PostgreSQL test) | PASS | pendapatan hanya PAID (150.000), menunggu 350.000/1 + waktu terlama; registrasi 3/1/1/1; kuota per kategori (lunas/ditahan/sisa) sama dengan menu Peserta; kehadiran peserta 1/1, tamu 1/2; scope door tanpa uang/email; HTTP SCANNER → door, ADMIN → full, tanpa sesi 401, no-store |
| Backend / frontend | PASS | backend 14 file / 100 tes, frontend 24 tes; tsc + eslint bersih |
| Browser VPS dev (1280/390) | PASS | kartu acara (DEMO, TBA, Dipublikasikan, manual), "Semua beres", Rp 150.000 terverifikasi, kuota 2/10 & 7/20, kehadiran 1/1 & 0/1, 5 pendaftar terbaru; tanpa overflow/error |

## 2026-12-07 (sesi 2j) — Benefit bersama + prizepool (OWN-1207-2)

| Check | Result | Evidence |
|---|---|---|
| Unit/HTTP event settings | PASS | `readEventExtras` (JSON + fallback), `PATCH /extras` validasi 422, CSRF 403, audit `EVENT_EXTRAS_UPDATED`, prize hanya TOURNAMENT di view publik |
| Integrasi (PostgreSQL test) | PASS | benefit sama di kedua kategori dengan urutan input, `notice` lama di `publishedContent` tetap ada, VERSION_CONFLICT untuk `updatedAt` usang, benefit dihapus = nonaktif di semua kategori |
| Backend / frontend | PASS | backend 14 file / 102 tes, frontend 24 tes; tsc + eslint bersih |
| Browser VPS dev (Edge 1280/360) | PASS | simpan via UI admin → notifikasi sukses; kartu Mini Tournament: prizepool + 4 benefit; Fun Match: 4 benefit tanpa prizepool; aside `/register/tournament` menampilkan prizepool; tanpa overflow/error console |

## 2026-12-07 (sesi 2k) — Jadwal acara + countdown (OWN-1207-12)

| Check | Result | Evidence |
|---|---|---|
| Unit/HTTP | PASS | `readSchedule` (endsAt/confirmed butuh start, venue kosong = null), `scheduleText` "Sabtu, 12 Desember 2026 · 15.00–21.00 WIB", `PATCH /schedule` 422 (format, end ≤ start, end tanpa start, final tanpa tanggal, venue >120), audit, jadwal tampil di view publik DRAFT |
| Integrasi (PostgreSQL test) | PASS | simpan jadwal → kolom + `publishedContent.schedule`, kunci lain tetap, VERSION_CONFLICT; email tiket berisi "Jadwal acara" & teks "Jadwal: TBA. Venue: TBA." untuk acara tanpa tanggal |
| Frontend unit | PASS | konversi input WIB ↔ ISO +07:00, format Jakarta (`12.12.2026`, `15.00–21.00 WIB`) |
| Backend / frontend | PASS | backend 14 file / 104 tes, frontend 26 tes; tsc + eslint bersih |
| Browser VPS dev (Edge 1280/390/360) | PASS | hero/band/section "Save the date" menampilkan 12 Des 2026 15.00–21.00 WIB + "Jadwal dapat berubah", countdown berjalan (juga dengan reduced motion), kartu Fun Match Rp 175.000; tanpa overflow/error console |
| E-ticket & email di browser/inbox | NOT VERIFIED | belum ada registrasi uji ber-tiket di dev yang boleh dipakai (data owner tidak dikirimi ulang) |

## 2026-12-07 (sesi 2l) — Technical meeting + rename BREAK THE COURT: VOLUME 1

| Check | Result | Evidence |
|---|---|---|
| Unit/integrasi | PASS | `scheduleText().meeting` "Jumat, 11 Desember 2026 · 19.00 WIB"; email tiket memuat "Technical meeting"; `PATCH /schedule` menyimpan & mengaudit `title`, 422 untuk nama < 3 karakter |
| Backend / frontend | PASS | backend 14 file / 104 tes, frontend 26 tes; tsc + eslint bersih |
| Browser VPS dev (Edge 1280/360) | PASS | hero "BREAK THE COURT: VOLUME 1", judul tab "Break the Court: Volume 1 · HIPMI PT UNJ × Novara", section tanggal 2×2 dengan technical meeting, FAQ, eyebrow halaman daftar; tanpa overflow/error |
| E-ticket & email di inbox | NOT VERIFIED | belum ada registrasi uji ber-tiket |

## 2026-12-08 — Kontak footer (OWN-1207-3) + konfigurasi deploy backend (F12-T01/T02)

- Footer: tagline "Pengusaha Pejuang, Pejuang Pengusaha", email `mailto:`, Instagram @hipmi_unj (link), LinkedIn HIPMI PT UNJ (teks, URL belum diketahui), ikon Lucide (Mail/Instagram/Linkedin). File: `frontend/src/components/landing/site-footer.tsx`, `frontend/src/app/globals.css`.
- Root `package.json`: `build:backend` (contracts → `prisma generate` → tsc) dan `start:backend`.
- `backend/prisma.config.ts`: perintah offline (`generate`) tidak lagi gagal saat `DATABASE_URL` kosong di build; perintah online tetap butuh URL dan guard production tidak berubah.
- `DEPLOYMENT_GUIDE.md`: section service `backend`, migration terkontrol, service `frontend` mode normal, verifikasi. Belum dideploy.
- BLOCKER (perlu keputusan owner): `admin:create`/`db:seed` menolak production, jadi belum ada jalur bootstrap event + akun admin production.
- Tes: frontend lint/tsc PASS, 26 tes PASS; backend lint PASS, 104 tes PASS; `npm run build:backend` PASS; `DATABASE_URL= prisma generate` PASS. Screenshot footer Edge 1440/768/360 tanpa overflow.

## 2026-12-08 Script bootstrap production + panduan deploy owner

- Keputusan owner 2026-12-08: buat jalur bootstrap production terkontrol.
- Baru: `backend/prisma/bootstrap-production.ts` (script `bootstrap:production`), `backend/src/infrastructure/production-bootstrap.ts`, `backend/prisma/cli-prompt.ts` (prompt tersembunyi dipakai bersama `create-admin.ts`), `backend/tests/production-bootstrap.integration.test.ts`.
- Guard: hanya `novara_hipmi` + `HIPMI_ALLOW_PRODUCTION_DB=1` + ketik ulang nama DB; password min. 12 karakter; idempoten (event yang ada tidak diubah, akun ada dilewati kecuali `ADMIN_RESET_PASSWORD=1`); satu transaksi + advisory lock + audit log.
- `DEPLOYMENT_GUIDE.md`: section "Panduan langkah demi langkah (owner)" langkah 0–7 (secret, role runtime, backup, backend, migration, bootstrap, frontend, verifikasi).
- Tes: backend lint + tsc PASS; vitest 15 file / 105 tes PASS (tes bootstrap di DB test lokal dalam transaksi yang di-rollback); uji guard CLI tanpa koneksi PASS (tanpa flag, DB non-production, konfirmasi salah, password pendek, DB tak terjangkau); `npm run build -w backend` PASS. **Belum pernah dijalankan ke production.**

## 2026-12-08 (sesi 2p) — Biaya admin per pendaftaran

- Permintaan owner: biaya admin diatur di admin, hanya muncul saat pembayaran di formulir pendaftaran.
- Penyimpanan tanpa migration: `Event.publishedContent.adminFeeIdr`; diedit di kartu "Benefit, prizepool & biaya admin" (`PATCH /admin/event-settings/extras`, audit `EVENT_EXTRAS_UPDATED`).
- Server: total = harga tiket + biaya admin saat pendaftaran dibuat; `priceSnapshotIdr` tetap harga tiket, `PaymentAttempt.amountIdr` = total. View create/status memuat `amountIdr` (total), `ticketPriceIdr`, `adminFeeIdr` (helper `backend/src/modules/registrations/amounts.ts`). Daftar peserta & email konfirmasi memakai total (email menampilkan rincian bila ada biaya). Kartu harga landing tidak berubah.
- Frontend: langkah "Periksa" dan "Bayar" di formulir serta halaman status `/tiket` menampilkan Harga tiket + Biaya admin + Total (`components/registration/amount-rows.tsx`) hanya bila biaya > 0.
- Tes: backend 15 file / 106 tes PASS (tes baru: biaya ditambahkan, disnapshot, perubahan biaya tidak mengubah pendaftaran lama; parsing `adminFeeIdr`); frontend 26 PASS; typecheck + lint root PASS. Browser: field admin di Edge 1280/390 (tidak disimpan ke DB dev). Langkah Periksa/Bayar dengan biaya > 0 **belum dicek visual** (event dev masih DRAFT).

## 2026-12-08 (sesi 2q) — No. WA peserta, syarat follow Instagram, grup WA

- Permintaan klien via owner: link grup WA setelah daftar, nomor WA, syarat follow IG HIPMI PT UNJ & SKITRAW. Keputusan owner: WA = field peserta di formulir; grup WA tampil **setelah pembayaran diverifikasi**; syarat follow = **unggah screenshot**; IG SKITRAW `https://www.instagram.com/skitrawyouthdepartement/`.
- Migration baru `20261208030000_whatsapp_follow_proof` (kolom `Registration.whatsapp` nullable, enum `FollowAccount`, tabel `FollowProof` unik per registrasi+akun, cascade). Diterapkan ke DB test lokal saja. **Belum** diterapkan ke DB dev VPS (perlu izin owner) — sampai itu, dev server yang memakai DB dev VPS gagal pada endpoint pendaftaran/peserta/pembayaran.
- Backend: contracts `whatsappSchema`/`normalizeWhatsapp`/`formatWhatsapp`, `FOLLOW_ACCOUNTS`, `whatsappGroupUrlSchema`; `RegistrationService.uploadFollowProof`, gate `FOLLOW_PROOF_REQUIRED`; route `POST /registrations/me/follow-proof/:account`, admin `GET /admin/payments/follow-proofs/:id/file`; storage folder `follows/`; rate limit unggah 10 → 30/15 menit/IP; email konfirmasi (syarat follow) + email tiket (link grup).
- Frontend: field WhatsApp + ringkasan + catatan syarat di formulir; `follow-proof-section.tsx` di bagian pembayaran (2 slot unggah, bukti bayar terkunci sampai lengkap); `/tiket` menampilkan WA + kartu "Gabung grup WhatsApp"; admin: thumbnail screenshot follow + WA (link wa.me) di review pembayaran dan detail peserta; field link grup per kategori di Pengaturan acara.
- Tes: backend 15 file / 106 tes PASS (fixture diperbarui; tes HTTP baru: 409 sebelum follow, PDF ditolak, akun tak dikenal 404, tanpa cookie 401, ganti screenshot tidak menambah baris, admin melihat file, peserta 401, link grup hanya setelah verifikasi); frontend 26 PASS; tsc + eslint PASS; `npm run build:backend` + build frontend normal PASS. Browser: field grup di admin 390px. Formulir/unggah follow/`/tiket` **belum dicek visual** (DB dev belum dimigrasi, event dev DRAFT).

## 2026-12-08 (sesi 2r) — Harga anggota HIPMI PT UNJ vs eksternal

- Permintaan owner: harga dibedakan (contoh Fun Match: anggota HIPMI PT UNJ Rp160.000, eksternal Rp175.000) dan eksternal tidak boleh tahu harga anggota lebih murah.
- Migration `20261208040000_member_price`: `Category.memberPriceIdr` (nullable). Diterapkan ke DB test lokal saja.
- Server memilih harga dari `delegationType` saat pendaftaran dibuat dan men-snapshot-nya; view publik dan kartu landing hanya memuat harga eksternal (`priceIdr`). Tes memastikan `toPublicView` tidak memuat harga anggota maupun link grup WA.
- Admin: kategori punya dua field "Harga eksternal / umum" dan "Harga anggota HIPMI PT UNJ" (kosong = sama). Label delegasi menjadi "Anggota HIPMI PT UNJ" / "Eksternal" di formulir, /tiket, review pembayaran, peserta.
- Formulir: langkah Periksa tidak lagi menampilkan nominal (agar mengganti pilihan delegasi tidak memperlihatkan selisih harga); rincian harga + biaya admin + total tampil di langkah Bayar dari server.
- Nilai 160.000/175.000 **belum** diisi di DB dev (menunggu migration DB dev VPS); diisi admin lewat Pengaturan acara.
- Tes: backend 15 file / 108 tes PASS; frontend 26 PASS; tsc + eslint PASS; build backend + frontend normal PASS. Belum dicek visual di browser (DB dev belum dimigrasi).

## 2026-12-08 (sesi 2s) — Pemisahan DB development vs production

- Permintaan owner: dua database terpisah agar data dev dan production tidak tercampur. Sudah ada (`novara_hipmi_dev` vs `novara_hipmi`); celah yang ditutup: backend production sebelumnya tidak memeriksa target DB. Baru `assertProductionDatabase()` (`backend/src/infrastructure/database-target.ts`), dipanggil di `server.ts` saat `NODE_ENV=production`.
- `DEPLOYMENT_GUIDE.md`: section "Pemisahan database development dan production" + Langkah 1b SQL `GRANT/REVOKE CONNECT` per role (dijalankan owner; agent tidak mengubah ACL production).
- Tes: `tests/database-target.test.ts` 13 PASS (2 tes baru).

## 2026-12-08 — Venue Maps, rename HIPMI BEYOND THE COURT, banner email

| Cek | Hasil | Catatan |
|---|---|---|
| Backend vitest | PASS 111/111 | termasuk round-trip alamat/link Maps dan lampiran `cid:event-header` |
| Frontend vitest | PASS 26/26 | |
| tsc + eslint (FE/BE) | PASS | |
| SMTP Gmail nyata | PASS | 1 email uji (data contoh) ke alamat owner atas permintaan owner |
| Screenshot hero Edge 360/1280 | PASS | judul tidak overflow |
- 2026-12-08: OWN-1208-3 diuji lokal. Pendaftaran Fun Match belum bayar dibuat lewat `RegistrationService.create` di DB test lokal (disposable). Outbox `REGISTRATION_CONFIRMATION` dirender oleh `EmailRenderer`, lalu dikirim via SMTP ke alamat yang diminta owner (sekali kirim, di luar allowlist, `.env` tidak diubah) → SENT, subjek "Pendaftaran REG-… diterima — selesaikan pembayaran". Nomor pendaftaran ada di subjek, baris "Nomor pendaftaran", footer dan versi teks. Data uji dihapus. Tes `payments.integration.test.ts` ditambah assert nomor pendaftaran di HTML + teks; `npx vitest run tests/payments.integration.test.ts tests/registrations.integration.test.ts` → 17/17 lulus. Sisa: verifikasi di production setelah publish.
- 2026-12-09: Catatan "cek folder Spam/Promosi" ditambahkan: halaman sukses daftar (`registration-form.tsx`), halaman status/tiket di baris Email (`ticket-status.tsx`), dan footer + versi teks email konfirmasi (`email-renderer.ts`, minta tandai "Bukan spam" agar email tiket masuk Kotak Masuk). tsc frontend/backend + eslint OK; frontend vitest 26/26; backend `payments` + `registrations` integration 17/17 (PostgreSQL lokal 5433 dinyalakan dulu dengan pg_ctl sesuai docs/LOCAL_DATABASE.md). Cek visual halaman belum dilakukan. OWN-1208-3 DONE: query read-only owner di production menunjukkan `REGISTRATION_CONFIRMATION` SENT untuk setiap pendaftaran. Perlu push + deploy `backend` dan `frontend`.
- 2026-12-09: OWN-1208-1 DONE (kode + tes). `ParticipantService.cancel/remove` + `adminActionsOf` (participants.ts), route `POST /api/v1/admin/participants/:id/cancel` dan `/:id/delete` (body `{reason}`, ADMIN/DEVELOPER, CSRF, 409 `ALREADY_CANCELLED`/`ALREADY_CHECKED_IN`/`HAS_PAYMENT_RECORDS`), detail peserta + `cancellation` dan `actions`, `server.ts` memberi storage. Panel Peserta: bagian "Tindakan admin" dengan dialog alasan; hapus permanen wajib mengetik no. registrasi. Tes `check-in.integration.test.ts` 11/11 (2 tes baru: batal peserta lunas → tiket REVOKED, QR ditolak, slot kembali, attempt tetap PAID/refund; tolak batal setelah check-in; hapus peserta belum bayar → baris + 3 file hilang, audit tanpa PII; HTTP 401/403/422/409/404). Frontend tsc + eslint + vitest 26/26. Cek visual panel belum (tunnel dev terputus).
- 2026-12-09: OWN-1209-1 DONE (kode + tes). `slotHoldingWhere()` = CONFIRMED, NEEDS_REVIEW, atau PENDING dengan attempt `PENDING_VERIFICATION` (formulir saja tidak memakan slot). `uploadProof` mengunci baris Category lalu menolak `CATEGORY_FULL` bila slot habis (cek awal + cek ulang di dalam lock). `RegistrationStatusView.slots {left, full}`, dan `canUploadProof` false saat penuh. Halaman pembayaran menampilkan sisa slot atau peringatan "Jangan transfer". Teks "slot ditahan/aman" diganti (email konfirmasi, halaman sukses, status, admin). Tes: seluruh backend 114/114 (tes baru unggahan bersamaan untuk slot terakhir → tepat 1 diterima, penolakan bukti membuka slot), frontend 26/26, tsc + eslint OK.
- 2026-12-09: OWN-1209-2 DONE di kode. Env `ADMIN_NOTIFY_EMAILS` (daftar email divalidasi), enum `EmailKind.ADMIN_PAYMENT_NOTIFICATION` + migration `20261209020000_admin_payment_notification` (diterapkan ke DB test lokal saja; DB dev VPS menunggu izin owner + tunnel; production oleh owner). `uploadProof` membuat outbox `admin-proof:<proofId>` dalam transaksi yang sama; renderer mengirim ke semua alamat panitia, dilewati bila env kosong atau bukti sudah ditinjau; AllowlistTransport mendukung banyak penerima. Tes: backend 116/116 (tes notifikasi + allowlist multi-penerima + config), tsc + eslint OK, `npm run build:backend` + `build:frontend` OK.
- 2026-12-09: OWN-1208-2 DONE (kode + tes). Modul `backend/src/modules/reports/` (`ReportService.read()` + `csv(kind)`, `csv.ts`): `GET /api/v1/admin/reports` (JSON keempat laporan) dan `GET /api/v1/admin/reports/:kind.csv` (`participants`, `finance`, `benefits`, `guests`; lainnya 422), ADMIN/DEVELOPER, no-store, audit `REPORT_EXPORTED`. CSV: pemisah `;`, BOM UTF-8, CRLF, sel diawali `= + - @` tab/CR diberi `'`. Frontend: menu "Laporan" (`/admin/reports`, managerOnly), tab Berita acara / Laporan keuangan / Daftar hadir & rekap peserta / Rekap benefit & tamu, tombol Unduh CSV + Cetak / simpan PDF (`window.print()`, `body[data-print=report]`, `@page` A4, header tabel berulang, baris tidak terpotong). Catatan berita acara diketik di layar, ikut tercetak, tidak disimpan. Tes: backend 16 file 119/119 (unit CSV + integrasi laporan: tahap, pendapatan terverifikasi, refund, kehadiran, benefit, tamu, akses SCANNER 403/tanpa sesi 401, audit), frontend tsc + `npm run lint` + vitest 26/26, `npm run build:backend` + `build:frontend` OK (rute `/admin/reports` statis). Cek visual: Playwright dengan API tiruan (data TEST), layar 1280 px + PDF A4 media print untuk berita acara dan daftar hadir: rapi, tanpa tumpang-tindih. Batasan: penukaran benefit belum punya alur/UI (hanya schema), jadi rekap benefit kosong sampai fitur itu ada; nomor halaman bergantung opsi header/footer browser; belum dicek terhadap DB dev VPS (tunnel putus).
- 2026-12-09: Laporan (OWN-1208-2) memakai banner resmi `frontend/public/assets/logos/header.jpeg` sebagai kop di keempat laporan (menggantikan teks kop; `next/image`, `.report-banner`, ikut tercetak tanpa opsi background). Judul laporan + waktu cetak tetap di bawah banner. Tes: frontend tsc + `npm run lint` + vitest 26/26, `build:frontend` OK. Cek visual Playwright (API tiruan, data TEST): layar 1280 + 390 dan PDF A4 media print daftar hadir: banner tampil penuh, tabel tidak bergeser.
- 2026-12-09: OWN-1209-3 DONE (kode + tes). Undo check-in peserta dan tamu (keputusan owner: admin kapan saja + scanner 5 menit untuk check-in miliknya; tolak bila benefit sudah diambil). Backend: `CheckInService.undo` (lock baris Ticket/Guest, hapus `Attendance`/`GuestAttendance`), `POST /api/v1/admin/check-in/undo` `{code, reason}` → 200 scan view / 403 `UNDO_NOT_ALLOWED` / 404 / 409 `NOT_CHECKED_IN` / 409 `BENEFIT_TAKEN` / 422, audit `CHECK_IN_UNDONE` (alasan + waktu & petugas asli). Kontrak `checkInUndoRequestSchema`, `SCANNER_UNDO_WINDOW_MINUTES`, `actions.canUndoCheckIn/undoCheckInBlockedReason`. Frontend: komponen bersama `undo-check-in-form.tsx` dipakai di scanner (kartu Masuk & Sudah check-in), detail Peserta (Tindakan admin) dan Guest list (ikon di baris tamu hadir); `canOfferUndo` mencerminkan aturan server. Tanpa migration. Tes: backend 16 file 121/121 (2 tes baru: aturan peran/5 menit, undo bersamaan → tepat 1, benefit, tamu, pembatalan pendaftaran setelah undo; HTTP 401/422/200/409/403/404 + audit), frontend 29/29 (unit `canOfferUndo`), tsc + `npm run lint` + `build:backend` + `build:frontend` OK. Cek visual Playwright (API tiruan, data TEST) 390 px: scanner Masuk → form alasan → Check-in dibatalkan, dialog Guest list.
- 2026-12-09: OWN-1209-4 diuji lokal. `tests/participant-purge.integration.test.ts` (2 tes, DB test lokal, transaksi selalu di-rollback): semua data peserta/tamu (tim, bukti follow, pembayaran + bukti, tiket, check-in, benefit, email, tamu + check-in, webhook) terhapus, admin/acara/kategori/pengaturan pembayaran tetap, audit +1; pratinjau tanpa nama/email; data berubah → `changed`, tidak ada yang dihapus. CLI dicoba: DB dev VPS ditolak; pratinjau di DB test lokal tampil (8 pendaftaran fixture, tanpa data pribadi); `PURGE_EXECUTE=1` + konfirmasi salah → ditolak, exit 1 (tidak ada penghapusan nyata). Suite backend 123/123 (17 file), `npm run lint` exit 0, `tsc` (typecheck + build config) exit 0.
