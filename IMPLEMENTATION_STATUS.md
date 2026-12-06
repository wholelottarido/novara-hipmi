# Implementation Status — HIPMI Padel × Novara

## Current state

- **Updated:** 2026-12-06, Asia/Jakarta
- **Current phase:** Fase 2–3, database foundation and backend platform
- **Current task:** F12-T00 frontend-preview siap di-deploy owner via EasyPanel Railpack (menunggu deploy & verifikasi); berikutnya migration constraint DB lalu F05
- **Overall status:** IN_PROGRESS
- **Active agent:** Claude Code
- **Production access:** Not authorized and not used

## Task summary

| ID | Status | Result |
|---|---|---|
| F01-T01–F01-T05 | DONE | Git/npm monorepo, continuity docs, aligned specs, passing workspace foundation and 69 assets |
| F02-T01 | DONE | PostgreSQL 18.7 native di Laragon, 127.0.0.1:5433, dev/test terpisah, terverifikasi |
| F02-T02 | DONE | Prisma schema covers event, registration, payment, ticket, attendance, email, settings and audit domains; validation passes |
| F02-T03 | DONE | Migration `20261206060112_init` diterapkan ke dev dan test (22 tabel); seed draft aman |
| F03-T01 | DONE | Request IDs, redacted logs, Helmet/CORS, typed errors, reusable Zod validation and safe payload errors are tested |
| F03-T02 | DONE | Auth HTTP teruji in-memory + integration test PostgreSQL + login E2E browser |
| F03-T03 | DONE | `requireAdmin(...roles)` 401/403 + audit `AUTHZ_DENIED`; recorder Prisma teruji; route domain wajib memakainya |
| F04-T03 | DONE | Button/TextField/PasswordField/Alert/StatusPill/Skeleton/Dialog + 9 tes unit |
| F03-T04 onward | NOT_STARTED | See `IMPLEMENTATION_PLAN.md` |
| F04-T01/F04-T02 | IN_PROGRESS | Landing lengkap sesuai DESIGN.md §3, token hex resmi, menu mobile, motion tanpa hydration mismatch; QA browser 4 lebar lulus. Sisa: admin shell, 390/tablet screenshot formal, F04-T03 primitives |

## Checkpoint log

### 2026-12-06, F01 foundation complete

**Completed**

- Initialized Git `main`, npm workspaces and one lockfile.
- Created independent Next.js frontend, Express backend and shared contracts workspaces.
- Moved and verified all 69 manifest assets in `frontend/public/assets`.
- Added Option B landing foundation, native local database contract and cross-agent documentation.
- Preserved the existing `CLAUDE.md` and `HANDOFF_TEMPLATE.md`.

**Actual validation**

- `npm run lint`: PASS.
- `npm run typecheck`: PASS.
- `npm run test:run`: PASS, 4 tests at the foundation checkpoint.
- `npm run build`: PASS for contracts, Express and Next.js 16.5.
- Hallmark static sweep: all actionable floor checks pass; rule 19 still flags the explicitly required headline `PLAY. CONNECT. COMPETE.`. Render tier was unavailable because its optional `puppeteer-core` dependency is not installed.

### 2026-12-06, F02 schema and F03 middleware checkpoint

**Completed**

- Added Prisma 7 configuration, PostgreSQL adapter and comprehensive relational schema.
- Added a local-only draft seed that rejects non-loopback/non-5433 database targets.
- Documented separate native `hipmi_padel_dev` and disposable `hipmi_padel_test` databases.
- Added typed HTTP errors, standardized error envelopes, reusable Zod request validation, malformed JSON handling and payload-limit handling.

**Database/migrations**

- `prisma validate`: PASS using a placeholder local connection URL.
- Prisma Client generation: PASS, version 7.10.1.
- No database was accessed and no migration was created/applied because Laragon has no PostgreSQL binary/service.
- No production connection, credential or data was used.

**API changes**

- `GET /api/v1/health` remains implemented.
- All unknown endpoints return standardized `NOT_FOUND` envelopes.
- Validation, malformed JSON and oversized payload failures now use safe typed envelopes.

**Frontend changes**

- Added shared route entrance, hero stagger, scroll reveal and restrained parallax primitives using `motion/react`.
- Added reduced-motion handling and preserved keyboard focus behavior.
- Added honest registration/category status pages and admin entry status so visible CTAs no longer terminate at 404.

**Tests actually run after middleware**

| Command | Outcome |
|---|---|
| `npm run lint -w backend` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm run test:run -w backend` | PASS, 2 files / 4 tests |

**Known blockers/risks**

- Laragon currently contains MySQL only; PostgreSQL 18 must be added by an authorized workstation owner before database validation.
- Active Node `24.7.0` is below the repository requirement `>=24.11.0`; upgrade before relying on Prisma CLI/runtime work.
- Official event facts, branding, bank details, email sender and Midtrans credentials remain external launch gates.
- Entire repository remains uncommitted and untracked; do not clean or reset it.

**Next action**

After authorized PostgreSQL 18 installation in Laragon, follow `docs/LOCAL_DATABASE.md`, verify both local databases, generate/apply the initial migration and run the safe seed. Until then, continue auth domain and UI work without claiming F02-T01/F02-T03 complete.

### 2026-12-06, Claude Code — F03-T02 auth HTTP layer (DB-independent)

**Rekonstruksi dari sesi Codex yang terputus**

- Ditemukan pekerjaan F03-T02 yang belum tercatat di HANDOFF: `backend/src/auth/{auth-service,password,session-crypto}.ts` + `tests/auth-service.test.ts` (5 tes). Belum diwire ke Express/Prisma.

**Completed**

- Kontrak bersama `adminRoleSchema`, `adminLoginRequestSchema`, `adminSessionResponseSchema` (`packages/contracts`).
- `POST /api/v1/admin/auth/login`, `GET /api/v1/admin/auth/session`, `POST /api/v1/admin/auth/logout`.
- Cookie sesi HttpOnly, SameSite=Strict, Path=/, Secure + prefix `__Host-` di production; token disimpan sebagai hash.
- CSRF: HMAC id sesi, wajib di header `x-csrf-token` untuk metode unsafe pada route terautentikasi.
- Origin guard untuk semua POST/PUT/PATCH/DELETE `/api/v1` (403 `ORIGIN_REJECTED`).
- Rate limit login in-memory: 5 gagal per email+IP dan 30 gagal per IP per 15 menit (429 + `Retry-After`). Catatan: hanya valid untuk satu instance backend.
- `requireAdmin(...roles)` (awal F03-T03): 401 anonim, 403 role salah + audit `AUTHZ_DENIED`.
- Audit login sukses/gagal/rate-limited/logout tanpa email/password; IP disimpan sebagai HMAC.
- `PrismaAuthRepository`, `PrismaAuditRecorder`, `createPrismaClient`; `server.ts` mengaktifkan auth hanya bila `DATABASE_URL` + `SESSION_SECRET` ada (wajib di production).
- CLI `npm run admin:create -w backend` (env-only password, loopback:5433 guard, audit, revoke sesi saat reset).

**Tests actually run**

| Command | Outcome |
|---|---|
| `npm run lint -w backend` | PASS |
| `npm run typecheck -w backend` | PASS |
| `npm run test:run -w backend` | PASS, 4 files / 20 tests |
| `create-admin.ts` tanpa DATABASE_URL/password pendek, dan target non-lokal | Ditolak, exit 1 (sesuai harapan) |

**Belum diverifikasi:** repository Prisma dan CLI terhadap database nyata (F02-T01 masih BLOCKED).

### 2026-12-06, Claude Code — F04 landing visual (atas permintaan owner)

**Completed**

- `npm run dev` dijalankan untuk preview owner (frontend :3001, backend :4000; auth admin nonaktif tanpa DB).
- Landing dibangun ulang sesuai DESIGN.md §3: header sticky dengan mark + `PT UNJ / 2026`, nav (Tentang, Kategori, Cara daftar, FAQ, Tiket Saya), menu mobile aksesibel (aria-expanded, Escape, fokus kembali); hero split dengan `COMPETE.` lime dan dua CTA; info band lime; About; kategori `01 / CHOOSE YOUR GAME` kartu putih vs navy dengan angka besar, biaya/slot "menunggu konfirmasi", data yang diperlukan; `02 / ROAD TO THE COURT` empat langkah; `03 / QUESTIONS` tujuh FAQ; final CTA; footer.
- Token warna diganti ke hex resmi DESIGN.md §2 (sebelumnya oklch yang bergeser); alias lama dipertahankan agar halaman register/admin tetap jalan.
- Halaman baru `/tiket` (penjelasan akses tautan privat; tanpa lookup palsu) dan `src/app/icon.svg` (menghilangkan 404 favicon).
- `/register/[category]` memakai header/footer bersama.

**Bug yang diperbaiki**

- `Reveal` sebelumnya me-render `opacity:0` di HTML server: konten di bawah hero tidak terlihat untuk reduced-motion yang belum scroll, tanpa JS, dan di screenshot. Kini progressive enhancement (hanya elemen di bawah fold yang disembunyikan di client lalu dianimasikan via `inView`).
- Hydration mismatch saat `prefers-reduced-motion: reduce` (primitive bercabang pada `useReducedMotion()` saat render). Page entrance, stagger hero dan entrance artwork kini CSS keyframes; parallax memakai motion value mulai 0.

**Data acara:** tidak ada harga, tanggal, venue, kuota, benefit atau kontak yang dikarang; semua berlabel tentatif.

**Tests actually run:** lihat `TESTING_REPORT.md` bagian 2026-12-06 Claude Code (lint/typecheck/23 tes/build PASS; QA browser PASS).

### 2026-12-06, Claude Code — F04-T03 UI primitives + admin login UI

**Completed**

- `frontend/src/components/ui/`: `Button` (varian accent/primary/ghost-light/outline/danger, loading + `aria-busy`), `TextField`/`PasswordField` (label, hint, error via `aria-describedby`, `aria-invalid`, toggle show/hide `aria-pressed`), `Alert`/`StatusPill`/`Skeleton` (status = teks + ikon, bukan warna saja; danger `role=alert`), `Dialog` (native `<dialog>` showModal, Escape, klik backdrop, fokus kembali ke pemicu).
- `frontend/src/lib/api.ts` (fetch same-origin, parsing envelope, Retry-After, network/5xx tanpa throw) dan `lib/admin-auth.ts`.
- `/admin/login`: panel bermerek, RHF + `adminLoginRequestSchema` bersama, error inline, fokus ke field pertama yang salah, loading "Memeriksa…", password dikosongkan + difokuskan setelah gagal, pesan khusus 401/429/404/origin. Tanpa credential demo.
- `/admin`: gate sesi (skeleton → redirect ke login bila 401/404), shell sidebar navy dengan item aktif lime, modul lain ditandai "Segera" (nonaktif, bukan link palsu), logout via dialog konfirmasi + CSRF.

**Tests actually run**

- `npm run test:run -w frontend`: PASS, 2 file / 10 tes (dari `C:\` huruf besar).
- Lint + typecheck frontend: PASS.
- Browser (Edge): `/admin` → redirect `/admin/login`; submit kosong → 2 error inline + fokus ke email; submit valid tanpa backend auth → alert "Layanan login belum aktif…", password dikosongkan, fokus ke password; overflow-X 0 di 1440; 0 error konsol.

**Belum:** login sukses end-to-end menunggu PostgreSQL (F02-T01).

### 2026-12-06, Claude Code — F02-T01/F02-T03 PostgreSQL 18 + login E2E

**Completed**

- PostgreSQL 18.7 (binary resmi EDB, SHA-256 terverifikasi) dipasang ke `C:\laragon\bin\postgresql\postgresql-18.7`; cluster `C:\laragon\data\postgresql-18` pada `127.0.0.1:5433`, `scram-sha-256`. Detail dan perintah start/stop di `docs/LOCAL_DATABASE.md`.
- Role `hipmi_dev` + database `hipmi_padel_dev`/`hipmi_padel_test`; `backend/.env` privat dibuat (tidak dicetak, diabaikan Git).
- `prisma migrate dev --name init` → `backend/prisma/migrations/20261206060112_init/` diterapkan ke dev; `prisma migrate deploy` ke test. Seed draft (harga/kuota 0, kategori nonaktif).
- Admin lokal `admin@hipmi-padel.local` (ADMIN) via `admin:create`; password di folder rahasia Laragon.
- Integration test `backend/tests/prisma-auth.integration.test.ts` (menolak target selain `*_test` loopback:5433, membersihkan datanya sendiri, dilewati bila `TEST_DATABASE_URL` kosong).
- Perbaikan UI: dialog kini di tengah (preflight Tailwind me-reset margin `<dialog>`); tinggi sidebar admin mobile.

**Tests actually run**

| Command | Outcome |
|---|---|
| `pg_isready -h 127.0.0.1 -p 5433` | accepting connections |
| `psql` sebagai `hipmi_dev` ke dev & test | `18.7`, `127.0.0.1`, `5433`, database benar |
| `npx prisma migrate dev --name init` | migration dibuat dan diterapkan |
| `prisma migrate deploy` (test) | semua migration diterapkan |
| `npm run db:seed -w backend` | event draft dibuat |
| `admin:create` dua kali | dibuat; percobaan kedua ditolak (exit 1) |
| Login E2E browser (Edge) | password salah → alert generik; login benar → `/admin`, cookie HttpOnly/Strict, sesi bertahan saat reload, logout via dialog → sesi dicabut, `/admin` redirect ke login; 0 error konsol |
| DB setelah E2E | audit `ADMIN_LOGIN_FAILED/SUCCEEDED/LOGOUT` + `ipHash`; sesi `revokedAt` terisi, tokenHash 64 hex |
| Root lint / typecheck / build | PASS |
| Root tests | PASS — frontend 10, backend 21 (termasuk integration DB), contracts 2 = 33 |

### 2026-12-06, Claude Code — Aset foto berlisensi + hero foto (permintaan owner)

**Completed**

- Riset aset komersial-gratis via 3 subagen (Pexels, Unsplash, Pixabay/Commons/ikon). 234 kandidat diunduh ke staging lokal, diverifikasi visual (contact sheet); 6 ditolak (anak di bawah umur, pose tidak pantas, tidak jelas padel). Unsplash+ (31) dan Commons CC BY/BY-SA tidak diunduh.
- `asset-library/` (gitignored image, manifest di-track): 228 foto WebP + `PHOTO_LIBRARY.json` (sumber, URL halaman, fotografer, lisensi, tanggal, catatan merek/pakaian) + `download.mjs` (unduh ulang; SAMPLE=1 untuk uji cepat).
- `frontend/public/assets/photos/`: 24 foto kurasi + `PHOTO_MANIFEST.json`; `icons/external/`: 13 ikon (Material Symbols padel Apache-2.0, UIX padel MIT, Tabler MIT, MDI) + `LICENSES.md`.
- Hero: foto full-bleed tanpa wajah atas permintaan owner — `balls-long-shadow-blue` (≥1024px) / `balls-shadow-blue-court` (<1024px) via `<picture>` + `getImageProps`, gradasi `#233BC5`, parallax, entrance CSS; label "01 / 26" disembunyikan <640px.
- About: mozaik `player-serve-blue`, `two-rackets-blue-court`, `net-blue-court` (pilihan owner). Kartu kategori memakai foto (`mixed-handshake-court`, `doubles-match-outdoor`).
- `ParallaxLayer` kini menerima `className`/`entranceClassName`/`range`.

**Tests actually run**

| Check | Outcome |
|---|---|
| Kontras teks putih hero (piksel latar persentil 98, teks disembunyikan) | min 5.9:1 (1440), ≥7.3:1 (≤768) — lulus AA |
| `currentSrc` hero | 1440/1024 → landscape; 768/390/360 → portrait |
| Overflow-X / error konsol (5 lebar) | 0 / 0 |
| Lazy image kategori/about setelah scroll | semua termuat |
| `SAMPLE=1 node asset-library/download.mjs` | 3 terunduh (Pexels/Unsplash/Commons), Pixabay manual |
| Root lint / typecheck / build | PASS |
| Root tests | PASS — frontend 11 (termasuk tes manifest foto), backend 21, contracts 2 = 34 |

**Catatan:** `player-serve-blue` hanya 1280 px (resolusi maksimum CDN Pixabay tanpa API). Foto dengan logo merek ditandai di manifest; jangan dipakai seolah sponsor.

### 2026-12-06, Claude Code — Scroll-triggered section animation (permintaan owner)

**Completed**

- `Reveal` kini punya varian `rise` | `stagger` | `clip` | `lines`, dan `SplitLines` untuk judul bermask. Tetap progressive enhancement: hanya elemen di bawah ~92% viewport yang disembunyikan di client; konten penuh pada SSR, tanpa JS, dan reduced-motion.
- Diterapkan: judul About/Kategori/Langkah/FAQ/CTA (baris naik dari mask + eyebrow fade + garis eyebrow tergambar), band lime dan FAQ (stagger), 4 langkah (stagger + garis lime per langkah), mozaik About (wipe dari bawah + zoom-out berurutan + aksen lime).
- Bug ditemukan saat QA & diperbaiki: varian `clip` memotong elemen yang diamati sehingga IntersectionObserver Chromium tidak pernah memicu (foto tetap tersembunyi). Clip-path dipindah ke `<img>`.

**Tests actually run:** tanpa JS / reduced-motion → 0 pending; mode normal → 13 pending sebelum scroll, 0 setelah scroll (1440 & 390); frame tengah animasi terekam; 0 error konsol; overflow-X 0; lint/typecheck/11 tes frontend/build PASS.

### 2026-12-06, Claude Code — Simetri layout, copy resmi, hero backhand, hierarki judul (permintaan owner, RYUX Build)

**Completed**

- Simetri (diukur di render): nav header di tengah halaman (+43px → 0) lewat grid `1fr auto 1fr` ≥1024px; catatan footer di tengah (+50px → 0); satu sistem kolom `--grid-halves` untuk About, heading section, FAQ dan CTA sehingga semua kolom kanan mulai di garis yang sama (x=740 @1440, 527 @1024; sebelumnya 3 sistem: 7/5, 6/6, 5/7); band lime mobile jadi grid 2×2 tanpa pemisah dan tanpa wrap (360–639px).
- Hierarki judul: skala `h2` dikembalikan ke baseline awal `clamp(2.5rem, 5vw, 4.75rem)` (72px desktop / 40px mobile; sempat turun ke 58/30px). Judul section membentang penuh di desktop, teks pendukung di kolom kanan bersama.
- Copy resmi: "TBA" untuk tanggal, venue, biaya, kuota dan jadwal technical meeting; "coming soon" untuk status registrasi; label "Slot" → "Kuota"; footer "© 2026 HIPMI PT UNJ × Novara". Tidak ada fakta/tanggal/urgensi baru.
- Hero memakai `player-backhand-blue-court.webp` (2880px, pilihan owner) di sisi kanan (backdrop mulai 30% lebar) dengan gradasi; band bawah di mobile.

**Tests actually run:** pengukuran Playwright/Edge di 1440/1024/768/390/360 (offset nav/footer 0, kolom kanan sejajar, `h2` 2 baris di desktop, overflow 0, 0 error konsol); kontras teks hero min 6,1:1; lint/typecheck/34 tes/build frontend PASS. Pemindai `@ryuxdsgn/design-intelligence` tidak dijalankan (ditolak pengaman eksekusi paket eksternal).

### 2026-12-06, Claude Code — Koreksi: foto backhand untuk section CTA, hero dikembalikan

- Owner mengklarifikasi: foto `player-backhand-blue-court` untuk section "Ready to play?", bukan hero. Hero dikembalikan ke `balls-long-shadow-blue` (≥1024px) / `balls-shadow-blue-court` (<1024px) via `<picture>` + `getImageProps`.
- Final CTA: backdrop foto di sisi kanan (mulai 25% lebar, parallax ringan), overlay biru, paragraf putih penuh + text-shadow.
- QA: kontras paragraf CTA awalnya 3,6:1 (gagal AA) → dinaikkan overlay → 6,5–6,9:1 (1024–1440), ≥5,9:1 mobile; judul ≥7,3:1. Kolom kanan CTA tetap sejajar (740/527). Hero `currentSrc` benar per lebar. Lint/typecheck/11 tes frontend/build PASS.

### 2026-12-06, Claude Code — Skala judul lebih tegas (permintaan owner)

- Token baru `--size-section-title: clamp(2.75rem, 6vw, 5.5rem)` dipakai semua `h2` termasuk CTA (86px @1440, 61px @1024, 44px mobile) dan `--size-hero-title: clamp(3rem, 7.6vw, 7.25rem)` (109px @1440); hero mobile `clamp(3rem, 14vw, 6rem)` (55px @390) agar tetap di atas judul section. Kolom copy hero 1.4fr/0.6fr hanya ≥1024px.
- Laporan owner "judul kecil banget" tidak tereproduksi di render bersih (64px sebelum perubahan); dugaan state HMR basi di tab owner. Dev server di-restart; owner diminta hard refresh.
- QA (Edge, animasi normal + scroll): 6 lebar, semua `h2` sama ukuran & 2 baris (desktop), hero muat tanpa terpotong, kolom kanan sejajar, overflow 0, 0 pending reveal, 0 error konsol. Lint/typecheck/11 tes frontend PASS.

### 2026-12-06, Claude Code — Penyederhanaan heading section (permintaan owner)

- Dihapus: eyebrow `01 / Choose your game`, `02 / Road to the court`, `03 / Questions`; kalimat "Biaya registrasi dan kuota peserta: TBA…" dan "Metode pembayaran saat ini…". Paragraf About dipindah ke kiri di bawah judul (max 44rem). Keputusan dicatat di DESIGN.md §3.
- QA (Edge, 1440/1024/390, animasi normal): About copy x = judul (150/31/16); jarak judul → kartu/langkah ±43–45px; judul FAQ sejajar atas dengan daftar; 0 pending reveal; overflow 0; 0 error konsol. Lint/typecheck PASS.

### 2026-12-06, Claude Code — F12-T00 Frontend preview untuk review klien (EasyPanel, tanpa Docker)

**Completed**

- Client Review Mode `NEXT_PUBLIC_PREVIEW_MODE=true` (build-time): `src/lib/preview.ts`; `apiRequest` tidak pernah fetch saat preview; `/admin` & `/admin/login` diganti `PreviewUnavailable` (tanpa form/credential); link admin footer disembunyikan; `PreviewBadge` fixed kanan bawah (non-interaktif); metadata robots noindex/nofollow; `next.config.ts` tanpa rewrite `/api` + header `X-Robots-Tag` saat preview; `app/robots.ts` Disallow semua (situs belum launch).
- `output: "standalone"` dihapus: Railpack menjalankan `next start` dari workspace hasil build; standalone hanya relevan untuk image Docker.
- Script: root `build:frontend` (contracts → frontend), `start:frontend`; frontend `start:prod` = `next start -H 0.0.0.0` (port dari `PORT`).
- Dokumen: DEPLOYMENT_GUIDE.md (konfigurasi EasyPanel siap salin + troubleshooting), AGENTS.md/CLAUDE.md/PROJECT_SPEC.md/IMPLEMENTATION_PLAN.md diselaraskan (tanpa Docker), README, `frontend/.env.example`.

**Tests:** lihat TESTING_REPORT.md bagian 2026-12-06 frontend-preview (semua PASS kecuali build Railpack sungguhan = NOT_RUN).

**Status:** siap deploy oleh owner; F12-T00 tetap IN_PROGRESS sampai deploy pertama diverifikasi dengan checklist DEPLOYMENT_GUIDE §6.

### 2026-12-06, Claude Code — Perbaikan build EasyPanel: native binary Linux hilang dari lockfile

- Gejala: `next build` di Railpack (Debian glibc, Node 24.11.1, npm 11.6.2) gagal `Cannot find module '../lightningcss.linux-x64-gnu.node'` saat memproses `globals.css`.
- Root cause: `package-lock.json` hanya merekam binary native win32 (bug npm/cli#4828 saat lockfile dibuat ulang di atas node_modules Windows). Direproduksi di WSL dengan versi Node/npm identik.
- Perbaikan: lockfile dibuat ulang dari salinan bersih tanpa node_modules (semua binary platform, versi sama dengan induk; tanpa perubahan versi aplikasi); tes regresi `frontend/tests/lockfile-natives.test.ts`; Install Command + `--include=optional`.
- Env build: pesan telemetry di log Railpack menunjukkan env service tidak sampai ke `next build` → `scripts/build-frontend.mjs` + script `build:frontend:preview` memaksa `NEXT_PUBLIC_PREVIEW_MODE=true` & `NEXT_TELEMETRY_DISABLED=1`; `next.config.ts` mencetak mode hanya pada fase build; `rewrites/headers` dibuat lint-clean.
- Catatan owner: error Mise sebelumnya diperbaiki manual dengan mengganti binary `mise-2026.1.3` glibc → musl di container EasyPanel (sementara, di luar repo).
- Tidak diubah: desain, `globals.css`, konfigurasi Tailwind, motion, Turbopack, arsitektur, metode Railpack.
- Tes: lihat TESTING_REPORT bagian perbaikan build Linux (Linux lama FAIL/reproduksi, Linux baru PASS, Windows PASS, 42 tes).

### 2026-12-06, Claude Code — Deploy ulang gagal lagi: npm gagal mendeteksi libc di builder

- Log owner: lockfile baru & mode preview sudah berlaku, tetapi `lightningcss-linux-x64-gnu` tetap tidak terpasang.
- Root cause: npm 11.6.2 menentukan glibc/musl dari isi `/usr/bin/ldd`; di image builder EasyPanel yang dimodifikasi (Mise musl) hasilnya tidak dikenali sehingga semua paket `libc:["glibc"]` dilewati tanpa error. Direproduksi di WSL dengan `ldd` stub via user namespace.
- Perbaikan: Install Command + `--libc=glibc` (terbukti); `scripts/native-preflight.mjs` dipanggil `build-frontend.mjs` untuk diagnosis (libc runtime, `/usr/bin/ldd`, daftar binary) dan fail-fast dengan petunjuk.
- Tidak ada perubahan dependency/lockfile tambahan, desain, Tailwind, Turbopack, maupun metode Railpack.

### 2026-12-06, Claude Code — Deploy ke-3: binary ada tetapi gagal dimuat di worker Turbopack

- Preflight owner menunjukkan semua binary terpasang; kegagalan terjadi saat worker PostCSS Turbopack memuat `.node`. Pesan "Cannot find module" adalah fallback lightningcss yang menelan error dlopen asli.
- Disingkirkan (dengan bukti): paket tidak terpasang, libgcc hilang, versi glibc. Tersisa: dlopen gagal di worker (dugaan tekanan memori VPS 2 GB) atau lingkungan worker berbeda.
- Instrumentasi: preflight memuat binary + mencetak memori/swap/overcommit/cgroup; `scripts/native-debug.cjs` dipreload ke semua proses `next build` untuk mencetak error dlopen asli. Terverifikasi di WSL (14 proses, build lulus).
- Tidak ada perubahan dependency, lockfile, desain, Tailwind, Turbopack, atau metode Railpack. Install/Build/Start Command EasyPanel **tidak berubah**.
- Next: owner deploy ulang dan kirim baris `[native-preflight]` + `[native-debug]`.
