# Implementation Status — HIPMI Padel × Novara

## Current state

- **Updated:** 2026-12-06, Asia/Jakarta
- **Current phase:** Fase 2–3, database foundation and backend platform
- **Current task:** F08-T01 Ringkasan, F08-T02 Peserta & Tiket, F09-T01 scanner DONE 2026-12-07; berikutnya benefit (F09-T03) / CSV (F09-T04)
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

### 2026-12-06, Claude Code — Akun dua password + menu admin & halaman Metode pembayaran

- Permintaan owner: satu email dengan password biasa (admin operasional hari H, guest list, dll.) dan password developer (mengatur metode pembayaran); sesi password biasa tidak boleh membuka halaman pembayaran.
- Backend: migration `admin_session_role` (role efektif per sesi, backfill least privilege); login selalu memverifikasi password biasa dan `DeveloperCredential` (tanpa kebocoran waktu); sesi DEVELOPER hanya dari password developer; otorisasi memakai role sesi; audit login menyimpan sessionRole/accountRole; endpoint `GET /api/v1/admin/settings/payment` (DEVELOPER-only, data asli); CLI `admin:create` + `ADMIN_DEVELOPER_PASSWORD`.
- Frontend: `AdminShell` bersama (sidebar per role, panel akses ditolak, logout dialog), `lib/admin-nav.ts`, menu Ringkasan / Peserta / Verifikasi pembayaran / Tiket / Scanner check-in / Guest list (Segera) + Metode pembayaran (DEV); halaman `/admin/settings/payment` read-only; preview mode menampilkan PreviewUnavailable.
- Akun lokal `admin@dev.com` dibuat (password lemah atas permintaan owner, hanya DB lokal; nilai password tidak dicatat di repo).
- Tes: TESTING_REPORT bagian akun dua password (50 tes PASS, E2E PASS).
- Belum: mengganti mode pembayaran (F10-T01 step-up + F10-T02 perubahan atomik/audit); modul guest list (F09-T02).

### 2026-12-06, Claude Code — Batas minimum password CLI 12 → 4 karakter

- Keputusan owner: minimum 4 karakter karena tidak ada akun admin lain yang akan ditambahkan. `backend/prisma/create-admin.ts` memakai `MIN_PASSWORD_LENGTH = 4`; flag `ADMIN_ALLOW_WEAK_PASSWORD` dihapus. Guard target database lokal tetap.
- Uji: password 3 karakter ditolak (exit 1), target non-lokal ditolak (exit 1); typecheck & lint backend PASS.

### 2026-12-06, Claude Code — Database development VPS via SSH tunnel, guard terpusat, uji end-to-end

**Kondisi aktual (dilaporkan owner):** frontend preview terdeploy (EasyPanel Railpack, HTTPS, noindex, replica 1/1); VPS RAM 1,9 GiB + swap 2 GiB; PostgreSQL 18.7 EasyPanel; dev DB `novara_hipmi_dev` (user `novara_dev`) via tunnel 127.0.0.1:15432; production `novara_hipmi` tidak dipakai. F12-T00 → DONE.

**Completed**

- `backend/src/infrastructure/database-target.ts`: allowlist `local-dev` / `vps-dev-tunnel` / `local-test`, blok production di semua tujuan, wajib loopback, deteksi perintah Prisma destruktif.
- `prisma.config.ts` menjaga semua perintah Prisma CLI (destruktif hanya di DB lokal disposable; production hanya `migrate deploy|status` + `HIPMI_ALLOW_PRODUCTION_DB=1` di masa depan).
- Seed dibuat ulang idempoten (upsert event/kategori/pengaturan, `update: {}`); `admin:create` dengan prompt password tersembunyi + konfirmasi, guard allowlist; integration test memakai allowlist (`local-test` saja); server dev memvalidasi & mencetak target DB.
- Skrip baru: `db:status`, `smoke:auth` (akun sementara, uji HTTP + audit, cleanup).
- VPS dev: status migration up to date, Prisma Client ter-generate, seed demo terpasang (2× tanpa duplikasi).
- Perbaikan tes time-bomb "expired session cookie".

**Tests:** TESTING_REPORT bagian database development VPS (8 unit guard, guard nyata, smoke 15/15, E2E browser, 58 tes root PASS).

**Menunggu owner:** membuat akun admin & developer dengan password kuat privat (`admin:create` interaktif); opsional merapikan baris `DATABASE_URL` ganda di `backend/.env`.

**Next:** F10-T01 (developer step-up re-auth) setelah owner meninjau laporan ini.

### 2026-12-06, Claude Code — AGENT_ACCESS.md diadopsi; insiden login 500; inventaris akses

- Owner menetapkan mode semi-otonom lewat `AGENT_ACCESS.md` (least privilege; production, root SSH, sudo bebas, Docker socket, kredensial di chat = DENY).
- Kredensial VPS/PostgreSQL yang dikirim owner di chat **tidak dipakai dan tidak dicatat**; owner disarankan merotasinya.
- Insiden: login gagal "Terjadi kesalahan pada server" → tunnel 15432 tertutup (P1001); diperbaiki agar backend menjawab 503 `DATABASE_UNAVAILABLE`. Akun `admin@dev.com` hanya ada di Laragon lokal.
- Tampilan error login diganti menjadi pesan inline + field invalid (tanpa kotak alert).
- Kepatuhan AGENT_ACCESS: preflight identitas koneksi di seed/admin:create/smoke; minimum password 12 untuk VPS dev (lokal tetap 4); `smoke:auth` ke VPS dev butuh approval. Pengakuan: `smoke:auth` sebelumnya dijalankan ke VPS dev (insert+delete akun sementara) sebelum kebijakan ini diterima.
- Konflik dilaporkan ke owner: permintaan menyalin `admin@dev.com` (password lemah) ke VPS dev vs AGENT_ACCESS "jangan menyalin credential demo/lemah ke VPS" dan "guard tidak boleh dilemahkan" → menunggu keputusan owner; tidak dieksekusi.
- Inventaris akses: tunnel DOWN; Laragon UP; dev server UP; preview 200 + noindex; GitHub sinkron; SSH agent (`novara-vps-agent`, key khusus) belum disiapkan; role DB khusus agent belum ada (agent memakai `novara_dev` lewat `.env` milik owner).
- Tes: TESTING_REPORT bagian insiden login 500 (62 tes PASS).
- Keputusan owner (2026-12-06, override AGENT_ACCESS.md): minimum password 4 karakter di semua target development termasuk VPS dev; owner memberi izin menulis ke DB VPS dev. Akun `admin@dev.com` (DEVELOPER + password developer) dibuat di VPS dev; login dua password terverifikasi (ADMIN → payment 403, DEVELOPER → 200). Nilai password tidak dicatat.

### 2026-12-06, Claude Code — Otomasi SSH tunnel DB development (DB_TUNNEL_SETUP.md)

- Status: **BLOCKED** pada langkah owner (DB_TUNNEL_SETUP.md §1–3). Pemeriksaan lokal read-only: key `novara_db_tunnel` belum ada; alias `novara-db` belum ada; service ssh-agent Disabled; host key VPS sudah ada di known_hosts; port 15432 dipakai tunnel manual (ssh.exe, tidak dikelola helper → helper akan menolak tanpa mematikan proses).
- Helper `scripts/ensure-db-tunnel.ps1` sudah ditinjau (mutex, hanya mengakui listener ssh.exe `novara-db` di 127.0.0.1, BatchMode + StrictHostKeyChecking, log di `%LOCALAPPDATA%\NovaraHipmi\Tunnel`); belum dijalankan.
- Aturan "Database tunnel — local Windows development" ditambahkan ke AGENTS.md (§3) dan CLAUDE.md.
- Berikutnya: owner menyelesaikan §1–3 dan menutup tunnel manual → agent menjalankan helper dua kali (started/existing) + `prisma migrate status` → catat hasil.
- Update setup tunnel (2026-12-06): owner menyelesaikan DB_TUNNEL_SETUP.md §1–3 (key `novara_db_tunnel` di ssh-agent, user VPS `novara_tunnel` forwarding-only, alias `novara-db`). Insiden: `authorized_keys` awalnya hanya berisi prefix (54 byte, key tidak ter-paste) → Permission denied (publickey); diperbaiki owner dengan menulis file dari PowerShell; fingerprint cocok. Uji manual `ssh -N -T novara-db` + DBeaver: Connected.
- Verifikasi agent: helper 2x → `TUNNEL_LISTENING ... (existing)` (listener = ssh.exe `novara-db` milik jendela owner, diakui sebagai managed); `prisma migrate status` → novara_hipmi_dev @127.0.0.1:15432, 2 migrasi, up to date; preflight identitas `novara_dev@novara_hipmi_dev`. Jalur `started` (helper membuka tunnel sendiri) BELUM diuji karena tunnel manual owner masih aktif.
- Setup tunnel otomatis **DONE** (2026-12-06): tanpa listener, helper → `started`, panggilan kedua → `existing`; tunnel tetap hidup setelah proses pemanggil selesai; `prisma migrate status` up to date; backend login akun fiktif → 401 (DB terjangkau). Keterbatasan: helper hanya bisa dijalankan dari sesi dengan execution policy proses yang mengizinkan (tool PowerShell agent); dari Git Bash/PowerShell biasa diblokir `RemoteSigned` ("not digitally signed") — policy tidak diubah, keputusan owner bila ingin dipakai manual. Setelah reboot owner perlu `Start-Service ssh-agent` + `ssh-add`.

### 2026-12-06, Claude Code — F10-T01 Developer step-up re-auth: DONE

- Koreksi: F10-T01 sebelumnya tertulis DONE di plan padahal hanya tabel `StepUpGrant` yang ada; kini benar-benar diimplementasikan.
- Baru: `backend/src/modules/step-up/step-up.ts` (StepUpService, PrismaStepUpRepository, scope `payment-mode:change`, TTL 5 menit, sekali pakai via UPDATE bersyarat, grant lama dihanguskan, verifikasi scrypt dengan dummy hash), `step-up-http.ts` (`POST /api/v1/admin/settings/payment/reauth`, DEVELOPER + CSRF, rate limit 5/akun & 20/IP per 15 menit, audit STEP_UP_FAILED/RATE_LIMITED/GRANTED tanpa secret); contracts `stepUpRequestSchema`, `stepUpResponseSchema`, `STEP_UP_SCOPES`; wiring `app.ts` (`deps.stepUp`) dan `server.ts`. Tanpa migrasi (tabel sudah ada di `init`).
- Tes: `tests/step-up.test.ts` 10/10, integrasi 4/4 (konsumsi paralel → 1), root lint/typecheck/test PASS (frontend 21, backend 50), uji langsung ke VPS dev PASS. Detail: TESTING_REPORT.md.
- Keterbatasan: grant terikat akun + IP hash (bukan sesi; skema tidak punya `sessionId`, menambahnya butuh migrasi). Rate limiter in-memory (reset saat restart, sesuai desain single instance). UI dialog konfirmasi masuk F10-T02.
- Berikutnya: F10-T02 — `PATCH /api/v1/admin/settings/payment` (grant + versi optimistik + transaksi + audit old/new/reason; hanya pendaftaran baru) dan UI radio card + dialog password developer.

### 2026-12-06, Claude Code — F10-T02 Payment mode settings: DONE

- Backend: `PrismaPaymentModeWriter` + `PATCH /api/v1/admin/settings/payment` (`payment-settings.ts`), `consumeGrantIn()` (konsumsi grant di dalam transaksi) + `stepUpRequiredError()` (`step-up.ts`), contracts `paymentModeChangeRequestSchema`, `STEP_UP_TOKEN_HEADER`; wiring `deps.paymentModeWriter`.
- Frontend: kartu metode jadi radio sungguhan (keyboard/screen reader), kolom alasan (`TextAreaField` baru di `ui/field.tsx`), dialog konfirmasi password developer, notifikasi sukses/konflik, reload otomatis; `apiRequest` menerima `headers`; `lib/admin-settings.ts` + `requestPaymentStepUp`, `changePaymentMode`; CSS kartu interaktif + reduced motion + tombol mobile.
- Tes: lihat TESTING_REPORT (HTTP 4/4, integrasi termasuk rollback/race/snapshot, browser nyata + mock). Root lint/typecheck/test PASS.
- Catatan: pendaftaran baru (F05-T03) harus membaca `PaymentSettings.activeMode` saat reservasi dan menyimpannya ke `Registration.modeSnapshot`.

### 2026-12-06, Claude Code — F09-T02 Guest list: DONE

- Backend: `backend/src/modules/guests/{guests,guests-http}.ts` (`PrismaGuestRepository`, router `/api/v1/admin/guests`: list/cari/filter, tambah tamu dengan kode otomatis/kustom, check-in wajib catatan identitas, sekali per tamu via UNIQUE + penanganan P2002, audit tanpa nama); contracts `guestCreateRequestSchema`, `guestCheckInRequestSchema`, `guestListQuerySchema`, `GuestView`, `GuestListView`; wiring `deps.guests`. Tanpa migrasi (tabel `Guest`/`GuestAttendance` sudah ada).
- Frontend: `/admin/guests` (`admin-guests.tsx`, `guest-list-panel.tsx`, `lib/admin-guests.ts`), menu Guest list aktif untuk semua role panitia; statistik, cari (debounce 300 ms), filter segmen, daftar, muat lebih banyak, dialog check-in (chip isi cepat), dialog tambah tamu (hanya ADMIN/DEVELOPER), state loading/kosong/error/memperbarui, update langsung setelah check-in, CSS responsif + reduced motion.
- Tes: TESTING_REPORT (HTTP 4/4, integrasi race 5→1, browser nyata). 3 tamu "(demo)" dibuat di VPS dev untuk uji.
- Keterbatasan: belum ada edit/hapus tamu, impor CSV, dan benefit tamu (F09-T03). F09-T01 (scanner) belum dikerjakan; guest list tidak bergantung padanya.

### 2026-12-06, Claude Code — F08-T03 Pengaturan acara/kategori + F05-T01 kartu landing: DONE

- Permintaan owner: formulir/kartu kategori diatur dari admin (harga, ketentuan, kuota, buka/tutup), kartu depan harus sesuai, admin bisa menutup saat penuh.
- Backend: `backend/src/modules/event-settings/{event-settings,event-settings-http}.ts` — `computeAvailability` (server menghitung open/full/closed/upcoming), `PrismaEventSettingsRepository` (hitung slot, update kategori transaksional dengan `updatedAt` optimistik, kuota ≥ terisi, aturan publikasi, benefit upsert/nonaktif), `GET /api/v1/public/event`, `GET/PATCH /api/v1/admin/event-settings[/event|/categories/:id]` + audit. Contracts baru (categoryUpdateRequestSchema, eventStatusUpdateRequestSchema, AdminEventSettingsView, PublicEventView, REGISTRATION_STATES). Tanpa migrasi.
- Frontend: `/admin/settings/event` (menu "Pengaturan acara", ADMIN/DEVELOPER; disembunyikan dari SCANNER) dengan status acara + dialog konfirmasi, editor per kategori (switch buka/tutup, meter slot, harga/kuota/pemain per tim, deskripsi, benefit, indikator belum disimpan); komponen `ui/switch.tsx`; landing `page.tsx` async membaca `lib/public-event.ts` (status chip, harga Rupiah, kuota + sisa slot, benefit, CTA nonaktif saat penuh/ditutup); `/register/[category]` mengikuti status yang sama.
- Keputusan/keterbatasan: "ketentuan" sementara memakai deskripsi singkat (≤280), pemain per tim dan benefit; kolom ketentuan khusus butuh migrasi (perlu persetujuan apply ke VPS dev). Formulir pendaftaran online (F05-T02) belum ada: kategori "dibuka" saat ini mengarah ke halaman yang menyatakan formulir sedang disiapkan.
- Tes: TESTING_REPORT bagian F08-T03/F05-T01. `next build` belum dijalankan.

### 2026-12-07, Claude Code — F05-T02/T03/T04 formulir pendaftaran + reservasi atomik + akses status: DONE

- Owner: poster resmi `docs/poster.jpeg` (fakta dicatat di IMPLEMENTATION_PLAN "Owner input 2026-12-07"); tugas besok OWN-1207-1..4 (rename BEYOND THE COURT, benefit sama + prizepool Tournament, kontak footer, logo menunggu upload).
- Backend: `backend/src/modules/registrations/{registrations,registrations-http}.ts` — `RegistrationService` (transaksi + `SELECT … FOR UPDATE` kategori, slot via `slotHoldingWhere` bersama, periode pendaftaran, snapshot harga/mode, TeamMember, PaymentAttempt, token akses HMAC dari idempotency key, hanya hash disimpan), router `/api/v1/registrations` (create, access, me, delete me; cookie peserta; rate limit; audit). `computeAvailability` kini memakai `registrationOpenAt/CloseAt`. Config baru `REGISTRATION_HOLD_HOURS` (24, provisional), `PARTICIPANT_SESSION_DAYS` (30). Tanpa migrasi.
- Frontend: `/register/[category]` menampilkan formulir saat dibuka (aside ringkasan + `components/registration/registration-form.tsx`: langkah Data → Periksa → Selesai, validasi dengan schema contracts, fokus terkelola, pilihan delegasi kartu, consent, tautan pribadi + salin); `/tiket` jadi status privat (`ticket-status.tsx`: tukar token fragment → cookie, URL dibersihkan, status/biaya/batas bayar, hapus akses); `lib/registrations.ts`, `lib/format.ts`; CSS + reduced motion.
- Tes: TESTING_REPORT 2026-12-07. Data uji tertinggal di VPS dev (4 registrasi PENDING berlabel uji: 1 Tournament, 3 Fun Match).
- Berikutnya: F06-T01 instruksi pembayaran manual (rekening resmi dari pengaturan; butuh data rekening dari panitia) dan F06-T02 unggah bukti; lalu menu Peserta (F08-T02).

### 2026-12-07 (sesi 2), Claude Code — checkpoint backend: hapus tamu + F06 pembayaran manual

- OWN-1207-5: `DELETE /api/v1/admin/guests/:id` (ADMIN/DEVELOPER, CSRF); tamu sudah check-in → 409 GUEST_CHECKED_IN; DELETE bersyarat (tanpa attendance) + tangani FK; audit GUEST_DELETED (kode undangan saja).
- F06-T01: rekening resmi di `PaymentSettings.manualBankConfig` via `PUT /api/v1/admin/settings/payment/bank` (DEVELOPER + step-up scope baru `payment-bank:change` + versi optimistik + audit PAYMENT_BANK_CHANGED old/new). `/reauth` kini menerima `scope`. Publikasi acara MANUAL ditolak tanpa rekening valid (409 PAYMENT_NOT_CONFIGURED). Status peserta menampilkan `paymentInstructions` hanya bila rekening valid.
- F06-T02: `POST /api/v1/registrations/me/payment-proof` (cookie peserta, body mentah PNG/JPEG/PDF ≤5 MB, magic bytes wajib cocok dengan Content-Type, rate limit 10/IP/15 menit) → `infrastructure/private-storage.ts` (nama acak, mode 600, SHA-256) + `PaymentProof` berversi (lama → SUPERSEDED), attempt → PENDING_VERIFICATION, slot ditahan selama verifikasi (`reservationExpiresAt = null`). Config `PRIVATE_UPLOAD_DIR`.
- F06-T03/T04: `backend/src/modules/payments/payment-review{,-http}.ts` — `GET /api/v1/admin/payments` (antrean MANUAL, filter/cari, hitungan), `GET /proofs/:id/file` (stream privat, nosniff, CSP sandbox, no-store, audit PAYMENT_PROOF_VIEWED), `POST /:id/approve` (bukti terbaru PENDING, FOR UPDATE, referensi mutasi unik, attempt PAID + registrasi CONFIRMED + outbox PAYMENT_APPROVED + audit), `POST /:id/reject` (alasan wajib, hold diulang, outbox PAYMENT_REJECTED + audit).
- Tes backend: 81/81 (baru: `tests/payments.integration.test.ts` 4 skenario, hapus tamu HTTP + integrasi, PUT /bank HTTP). Frontend menyusul.
- Frontend (sesi 2): Guest list tombol hapus + dialog (`guest-list-panel.tsx`, `lib/admin-guests.ts`); halaman developer: `step-up-dialog.tsx` (dialog password developer bersama, dipakai ganti metode & rekening), `manual-bank-section.tsx`; peserta `/tiket`: `payment-section.tsx` (instruksi + salin, unggah bukti, status bukti/alasan tolak); admin: menu **Verifikasi pembayaran** aktif (`/admin/payments`, `payment-queue-panel.tsx`, `lib/admin-payments.ts`: statistik, filter, cari, dialog lebar tinjau bukti gambar/PDF + riwayat, setujui dengan referensi mutasi, tolak dengan alasan, update langsung); `Dialog` mendapat `size="wide"`; `apiRequest` mendukung `rawBody`.
- Status: OWN-1207-5, F06-T01..T04 **DONE**. Tes: TESTING_REPORT 2026-12-07 sesi 2.
- Insiden: skrip uji menimpa pengaturan Fun Match owner di VPS dev → dipulihkan dari audit; rekening demo dikosongkan. Pelajaran: baca state dan pulihkan nilai persis sebelumnya.
- Berikutnya: F07-T01/T02 tiket QR saat pembayaran disetujui + halaman tiket; F07-T03 pengirim email outbox (sink lokal); menu Peserta (F08-T02).

### 2026-12-07 (sesi 2b), Claude Code — keputusan owner: OWN-1207-6/7/8 DONE

- OWN-1207-6: tamu yang sudah check-in boleh dihapus (`guests.ts` remove: attendance + tamu dalam satu transaksi; `GUEST_HAS_RECORDS` bila ada referensi lain); UI tombol hapus di baris "Hadir" + peringatan di dialog.
- OWN-1207-7: `PaymentReviewService.revokeApproval` + `POST /api/v1/admin/payments/:id/revoke` (alasan wajib, tidak menghapus data, registrasi kembali PENDING + hold, tiket dicabut bila ada, ditolak bila sudah check-in); UI "Batalkan persetujuan" di dialog detail pembayaran disetujui.
- OWN-1207-8: QRIS statis — contracts (`ManualQrisView`, header QRIS), `PrivateStorage.saveQris`, `readManualQris`/`PrismaManualBankWriter.updateQris`, route `PUT/DELETE/GET /api/v1/admin/settings/payment/qris`, `GET /api/v1/registrations/me/qris`, publikasi butuh rekening ATAU QRIS; frontend `qris-section.tsx`, pilihan saluran di `payment-section.tsx`, copy netral ("bukti pembayaran").
- Owner aktif memakai VPS dev selama sesi (membatalkan persetujuan, menghapus 4 tamu) — dicek via audit sebelum uji; uji agent dipulihkan.
- Tes: TESTING_REPORT sesi 2b. Berikutnya tetap: F07 tiket QR, email outbox sender, menu Peserta.
- OWN-1207-9 (2026-12-07): formulir pendaftaran kini 4 langkah — Data → Periksa → **Bayar** → Selesai. Setelah kirim, formulir memuat status lewat cookie peserta dan menampilkan `PaymentSection` (transfer/QRIS + unggah bukti) langsung; setelah bukti terkirim pindah ke Selesai ("menunggu verifikasi"). Komponen tautan pribadi dipisah (`PrivateLinkBox`). Uji browser dengan API di-mock (tanpa menulis DB dev).

### 2026-12-07 (sesi 2d), Claude Code — F07-T01/T02 tiket QR + OWN-1207-10 Tiket saya via nomor pendaftaran: DONE

- Backend: `modules/tickets/{ticket-crypto,tickets}.ts` (token acak, hash, AES-256-GCM, `issueTicketIn` dalam transaksi persetujuan, terbit ulang setelah pembatalan); `RegistrationService.ticketByToken` + `lookup`; route `GET /registrations/me/ticket`, `POST /registrations/lookup` (rate limit per IP & per nomor); config `TICKET_ENCRYPTION_KEY`; status view `ticket`.
- Frontend: `ticket-card.tsx` (QR via `qrcode`, unduh PNG, cetak, animasi reveal + reduced motion, print CSS); `/tiket` form "Cek pendaftaran & tiket" (nomor + email) menggantikan instruksi tautan; formulir pendaftaran menampilkan kotak "Simpan nomor pendaftaran" (tautan tidak lagi ditampilkan); copy FAQ/pembayaran diganti ke nomor pendaftaran.
- Keputusan keamanan: owner minta "masukkan nomor pendaftaran"; diimplementasikan nomor **+ email** karena PROJECT_SPEC melarang akses tiket hanya dengan ID. Owner dapat memutuskan lain.
- DEPLOYMENT_GUIDE: catatan env backend (`TICKET_ENCRYPTION_KEY`, volume `PRIVATE_UPLOAD_DIR`).
- Berikutnya: menu admin Tiket + Scanner check-in (F09-T01) memakai `tokenHash`; email outbox sender (F07-T03); menu Peserta (F08-T02).

### 2026-12-07 (sesi 2e), Claude Code — F07-T03 email outbox sender: DONE (SMTP menunggu App Password owner)

- Backend: `modules/email/{mail-transport,email-renderer,outbox-worker}.ts`; config `EMAIL_PROVIDER/SMTP_*/EMAIL_FROM/EMAIL_DEV_ALLOWLIST/EMAIL_WORKER_INTERVAL_SECONDS/PUBLIC_SITE_URL`; worker dijalankan di `server.ts` (berhenti saat shutdown); konfirmasi pendaftaran diantrikan di transaksi pendaftaran; email "approved" terpisah dihapus (email tiket menggantikannya).
- Owner memilih Gmail pribadi sebagai pengirim (alamat hanya di `.env` privat, tidak di repo/dokumen); development dibatasi allowlist.
- Template email disesuaikan desain situs (Option B).
- Berikutnya: owner isi App Password → uji kirim nyata ke alamat allowlist; lalu scanner check-in (F09-T01) dan menu admin Tiket (kirim ulang).
- 2026-12-07: `backend/.env` dirapikan atas permintaan owner (dikelompokkan, `DATABASE_URL` ganda → alternatif Laragon jadi komentar, bagian email Gmail; cadangan `.env.bak-2026-12-07`, gitignored). Owner mengisi App Password; backend mode SMTP + allowlist; 2 email uji "[UJI]" diterima server Gmail.
- 2026-12-07 keputusan owner (AskUserQuestion): **setuju migrasi aditif ke VPS dev** untuk undangan tamu; undangan dikirim otomatis saat tamu ditambahkan dengan email + tombol kirim ulang.

### 2026-12-07 (sesi 2f), Claude Code — OWN-1207-11 undangan tamu QR via email: DONE

- Migrasi aditif `20261207060000_guest_invitation` (disetujui owner) diterapkan ke lokal, test, VPS dev. Backend: `PrismaGuestRepository(db, crypto)` (token undangan + outbox dalam transaksi, `invite()` kirim ulang/ganti email dengan rotasi QR), route `POST /admin/guests/:id/invite`, renderer `GUEST_INVITATION` ("KAMU DIUNDANG."), worker/renderer mendukung baris outbox tamu, prefix QR `HPG1.`. Frontend: kolom email di tambah tamu, status undangan (termasuk "Pratinjau saja"), tombol & dialog kirim ulang.
- Temuan: alamat Gmail owner di `.env` berbeda dari yang ditulis di chat; allowlist mencegah kirim ke alamat yang salah. Dua `tsx watch` backend berjalan bersamaan — perlu owner tutup salah satu.
- Berikutnya: scanner check-in (F09-T01) untuk QR peserta `HPT1.` dan tamu `HPG1.`.

### 2026-12-07 (sesi 2g), Claude Code — F09-T01 scanner check-in + F08-T02 Peserta: DONE

- Owner: pengirim Gmail jadi eridholim69@gmail.com — `backend/.env` sudah memakai alamat itu (SMTP_USER, EMAIL_FROM, allowlist; dicek tanpa mencetak nilai), tidak ada perubahan.
- Backend: `modules/check-in/{check-in,check-in-http}.ts` — `POST /admin/check-in/scan` (lookup, tanpa menulis kehadiran) dan `POST /admin/check-in/confirm` (server me-resolve ulang kode; `Attendance.ticketId` UNIQUE + `FOR UPDATE` tiket). Menerima QR `HPT1.`/`HPG1.`, nomor `REG-…` dan kode undangan tamu; kode diketik & tamu wajib catatan identitas. Verdict READY / ALREADY_CHECKED_IN / NOT_PAID / TICKET_REVOKED / NOT_FOUND; audit `CHECK_IN_SCANNED`, `PARTICIPANT_CHECKED_IN`, `GUEST_CHECKED_IN`, `CHECK_IN_DUPLICATE`, `CHECK_IN_REJECTED` (id saja, catatan identitas di `reason`).
- Backend: `modules/participants/{participants,participants-http}.ts` — `GET /admin/participants` (cari, filter status/kategori, paginasi, statistik + kuota per kategori), `GET /admin/participants/:id` (pembayaran & bukti, tiket, check-in, riwayat email), `POST /admin/participants/:id/resend-ticket` (TICKET_RESEND, tidak dobel bila masih antre). ADMIN/DEVELOPER saja; SCANNER 403.
- Kontrak: `checkInScanRequestSchema`, `checkInConfirmRequestSchema`, `CheckInScanView`, `participantListQuerySchema`, `ParticipantListView`, `ParticipantDetailView`. Tanpa migrasi.
- Frontend: `/admin/scanner` (kamera belakang, BarcodeDetector → fallback `jsqr` dimuat saat perlu, jeda setelah satu kode terbaca, kamera mati saat halaman ditinggal/tab disembunyikan, input manual, kartu hasil berwarna + getar, riwayat perangkat), `/admin/participants` (statistik, bar kuota, filter, dialog detail, kirim ulang tiket). Menu Peserta & Scanner aktif; Peserta disembunyikan dari sesi SCANNER. `apiRequest` kini meneruskan `data` pada respons gagal (`details`).
- Dependensi baru frontend: `jsqr@^1.4.0` (Apache-2.0), dipasang via `--package-lock-only` + `npm install`.
- Berikutnya: menu admin Tiket (atau digabung ke Peserta), benefit (F09-T03), laporan CSV (F09-T04).

### 2026-12-07 (sesi 2h), Claude Code — Scanner balik kamera + menu admin Tiket (bagian F08-T02): DONE

- Scanner: tombol "Kamera depan/belakang" bila perangkat punya >1 kamera (`facingMode` exact → fallback ideal; video depan dicerminkan; loop decode lama berhenti otomatis lewat generation counter).
- Backend `modules/tickets/{ticket-admin,ticket-admin-http}.ts`: `GET /admin/tickets` (status tiket, status email terakhir SENT/PREVIEW/QUEUED/FAILED/CANCELLED/NONE, kehadiran, statistik, `technicalMeetingAt`), `POST /admin/tickets/:registrationId/resend`, `POST /admin/tickets/:registrationId/reissue` (alasan wajib; token baru atomik → QR lama NOT_FOUND di scanner; email tiket yang masih antre dibatalkan; TICKET_DELIVERY baru; ditolak bila sudah check-in/dibatalkan; audit `TICKET_REISSUED`). ADMIN/DEVELOPER saja. Logika kirim ulang dipakai bersama menu Peserta (`queueTicketResend`).
- "Belum terkirim" = tiket aktif, peserta belum hadir, belum ada email tiket yang benar-benar terkirim (pratinjau lokal tidak dihitung terkirim).
- Frontend `/admin/tickets`: statistik, peringatan tiket belum terkirim (+ target H-3 technical meeting bila tanggal diatur — belum bisa diatur di Pengaturan acara), cari/filter, Kirim ulang, dialog Terbitkan ulang. Menu Tiket aktif (disembunyikan dari SCANNER).
- Berikutnya: benefit (F09-T03), laporan CSV (F09-T04); field tanggal technical meeting di Pengaturan acara bila owner mau.

### 2026-12-07 (sesi 2i), Claude Code — F08-T01 Ringkasan admin: DONE

- Backend `modules/dashboard/{dashboard,dashboard-http}.ts`: `GET /admin/dashboard` menyusun data dari service yang sama dengan menu Peserta/Tiket/Pengaturan acara (angka selalu sama). Pendapatan = jumlah PaymentAttempt PAID saja; menunggu verifikasi = PENDING_VERIFICATION (+ yang terlama); email gagal semua jenis. Sesi SCANNER → `scope: "door"` (hanya kehadiran, tanpa uang/data peserta) — ditegakkan di server.
- Frontend `/admin`: kartu acara (status, tanggal/venue atau TBA, mode bayar), "Perlu tindakan" (Draft, bukti menunggu + lama menunggu, tiket belum terkirim/gagal, email lain gagal; masing-masing tautan), angka utama, kuota kategori, kehadiran peserta/tamu + tombol scanner, 5 pendaftar terbaru. `/admin/tickets?status=undelivered` memilih filter dari URL. `STATE_LABEL` diekspor dari event-settings-panel untuk dipakai ulang.

### 2026-12-07 (sesi 2j), Claude Code — OWN-1207-2 benefit bersama + prizepool Mini Tournament: DONE

- Kontrak: `eventExtrasUpdateRequestSchema` (benefits ≤10, `tournamentPrize` ≤120), `benefits` dihapus dari `categoryUpdateRequestSchema`; `AdminEventSettingsView.event.{benefits,tournamentPrize}`, kategori admin/publik + `prize`.
- Backend `event-settings.ts`: `readEventExtras` (baca `Event.publishedContent`, fallback gabungan benefit kategori lama), `updateEventExtras` (cek `updatedAt` event, gabung JSON tanpa menghapus kunci lain, sinkron `CategoryBenefit` semua kategori, yang dihapus dinonaktifkan). Route `PATCH /admin/event-settings/extras` + audit `EVENT_EXTRAS_UPDATED`. Tanpa migrasi.
- Frontend: kartu "Benefit & prizepool" di Pengaturan acara; blok prizepool lime di kartu Mini Tournament dan aside `/register/tournament`.
- VPS dev diisi sesuai poster lewat UI admin (permintaan owner). Nilai lama tercatat di HANDOFF.
- Tes: backend 14 file / 102 tes PASS; frontend 24 tes PASS; tsc + eslint bersih. Browser Edge 1280/360 PASS.
- Berikutnya: penukaran benefit (F09-T03) atau laporan CSV (F09-T04); konfirmasi owner untuk harga Fun Match Rp175.000 sesuai poster.

### 2026-12-07 (sesi 2k), Claude Code — OWN-1207-12 jadwal acara + countdown, harga Fun Match: DONE

- Kontrak: `EventScheduleView`, `eventScheduleUpdateRequestSchema`; `schedule` di view admin/publik/status/tiket.
- Backend: `readSchedule`/`scheduleSelect`, `updateEventSchedule` (tanpa migrasi: kolom Event + `publishedContent.schedule`), route `PATCH /admin/event-settings/schedule` + audit `EVENT_SCHEDULE_UPDATED`; email konfirmasi/tiket/undangan memuat jadwal & venue (`scheduleText`).
- Frontend: kartu "Jadwal acara" di admin, section "Save the date" + `EventCountdown` (mulai setelah hydrate, per detik, ringkasan sr-only), hero/band/FAQ dinamis, jadwal di e-ticket & Tiket Saya.
- VPS dev: harga Fun Match 175.000 via UI admin. Jadwal sudah diisi owner (12 Des 15.00–21.00, TM 11 Des 19.00, belum final).
- Owner: nama acara jadi "BREAK THE COURT: VOLUME 1" (OWN-1207-1, dikerjakan nanti).
- Tes: backend 14 file / 104 tes PASS; frontend 6 file / 26 tes PASS; tsc + eslint bersih. Browser Edge 1280/390/360 + reduced motion PASS.

### 2026-12-07 (sesi 2l), Claude Code — Technical meeting di section/tiket/email + OWN-1207-1 rename: DONE

- Technical meeting: section "Save the date" (grid 2×2), e-ticket, Tiket Saya, email konfirmasi & tiket QR (`scheduleText().meeting`, `formatMeeting`).
- Rename: `title` ditambahkan ke `eventScheduleUpdateRequestSchema` (audit `EVENT_SCHEDULE_UPDATED` mencatat nama lama/baru); hero + metadata `BREAK THE COURT: VOLUME 1`; VPS dev `Event.title` "HIPMI PT UNJ" → "BREAK THE COURT: VOLUME 1".
- Tes: backend 14 file / 104 tes PASS; frontend 6 file / 26 tes PASS; tsc + eslint bersih. Browser Edge 1280/360 PASS (tanpa overflow/error).
- Revisi owner: hero tiga baris "Break / the / Court" + tag pilox "Vol. 1" di samping COURT (Permanent Marker, Apache 2.0). Browser 1280/768/390/360 tanpa overflow/error; reduced motion tanpa animasi.

### 2026-12-07 (sesi 2m), Claude Code — OWN-1207-4 logo header/footer: DONE

- Logo transparan (`public/assets/logos/transparent/`), header 4 logo + nama acara + "HIPMI PT UNJ / 2026", footer "Presented by" + "Powered by: Novara".
- Insiden: `globals.css` sempat terhapus isinya oleh script agent; dipulihkan dari checkpoint file-history 17:08 + CSS logo diterapkan ulang.
- Tes: frontend tsc + eslint bersih, 26 tes PASS. Browser Edge 6 lebar layar PASS.

## 2026-12-08 (sesi 2n) — Kontak footer (OWN-1207-3) + konfigurasi deploy backend (F12-T01/T02)

- Footer: tagline "Pengusaha Pejuang, Pejuang Pengusaha", email `mailto:`, Instagram @hipmi_unj (link), LinkedIn HIPMI PT UNJ (teks, URL belum diketahui), ikon Lucide (Mail/Instagram/Linkedin). File: `frontend/src/components/landing/site-footer.tsx`, `frontend/src/app/globals.css`.
- Root `package.json`: `build:backend` (contracts → `prisma generate` → tsc) dan `start:backend`.
- `backend/prisma.config.ts`: perintah offline (`generate`) tidak lagi gagal saat `DATABASE_URL` kosong di build; perintah online tetap butuh URL dan guard production tidak berubah.
- `DEPLOYMENT_GUIDE.md`: section service `backend`, migration terkontrol, service `frontend` mode normal, verifikasi. Belum dideploy.
- BLOCKER (perlu keputusan owner): `admin:create`/`db:seed` menolak production, jadi belum ada jalur bootstrap event + akun admin production.
- Tes: frontend lint/tsc PASS, 26 tes PASS; backend lint PASS, 104 tes PASS; `npm run build:backend` PASS; `DATABASE_URL= prisma generate` PASS. Screenshot footer Edge 1440/768/360 tanpa overflow.

## 2026-12-08 (sesi 2o) — Script bootstrap production + panduan deploy owner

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
- 2026-12-08: owner menyetujui; `npm run db:deploy` ke `novara_hipmi_dev` menerapkan `20261208030000_whatsapp_follow_proof` + `20261208040000_member_price` (status: up to date). Panel admin (/admin, peserta, pembayaran, tiket, pengaturan) dimuat tanpa error di Edge.
- 2026-12-08: Detail alamat + link Google Maps venue (DONE). `EventScheduleView.venueAddress/venueMapsUrl`, disimpan di `Event.publishedContent.schedule` (tanpa migration). Validasi `isGoogleMapsUrl` (https, host Google Maps saja) di contracts + dibaca ulang di backend. Admin: field "Link Google Maps" + "Detail alamat" di Pengaturan acara → Jadwal. Publik: nama venue jadi tautan Maps (tab baru) + alamat di landing, /tiket dan e-ticket (`components/venue-link.tsx`). Tes: backend 111/111, frontend 26/26, tsc + eslint bersih.
- 2026-12-08: Owner: nama acara jadi **HIPMI BEYOND THE COURT** (menggantikan "BREAK THE COURT: VOLUME 1"). `frontend/src/lib/brand.ts`, hero (HIPMI / BEYOND / THE COURT, tag "Vol. 1" + font Permanent Marker dihapus), bootstrap production (`hipmi-beyond-the-court`), seed, DEPLOYMENT_GUIDE. `Event.title` di DB dev tetap diubah admin lewat Pengaturan acara. Email: header putih "HIPMI PADEL" diganti banner resmi `backend/assets/email-header.jpg` (1200×300, 46 KB, dari `frontend/public/assets/logos/header.jpeg`) sebagai lampiran inline `cid:event-header`; footer email "HIPMI BEYOND THE COURT". Tes kirim SMTP (Gmail novaraprojectid.hub) ke alamat uji owner: terkirim. Tes: backend 111/111, frontend tsc+eslint bersih; screenshot hero 360/1280 OK.
- 2026-12-08: Deploy production (dikerjakan owner di EasyPanel, dipandu agent). Langkah 1–2 DONE (bukti screenshot `\l` dari owner): role `hipmi_runtime` dibuat; `novara_hipmi` CONNECT hanya `ridho` (pemilik/migrasi) + `hipmi_runtime`, PUBLIC tanpa CONNECT, `novara_dev` tidak punya akses; `novara_hipmi_dev` hanya `novara_dev`. USAGE schema + default privileges (tabel/sequence milik `ridho`) ke `hipmi_runtime`. Owner memutuskan tidak merotasi password role pemilik (catatan launch gate). Berikutnya: langkah 3 backup, 4 service frontend (domain), 5 backend.
- 2026-12-08: Langkah 3 backup DONE (Manual Run, dilaporkan owner). Owner memiliki domain resmi `beyondthecourt.cloud` (aktif 2026-12-08); dipakai untuk service `frontend` (A record apex → IP VPS, HTTPS Let's Encrypt via EasyPanel). `FRONTEND_ORIGIN`/`PUBLIC_SITE_URL` backend = `https://beyondthecourt.cloud`. `www` belum dipasang.
- 2026-12-08: Production (owner, screenshot): service `backend` deploy OK (`hipmi_runtime@hipmi-padel_postgres/novara_hipmi (production)`, SMTP, listening 4000) setelah password role runtime disamakan dengan env. `db:deploy` (role `ridho`): "All migrations have been successfully applied". Bootstrap: event `hipmi-beyond-the-court` DRAFT, 2 kategori nonaktif, MANUAL; 1 akun DEVELOPER (email login admin, password tidak dicatat). Berikutnya: deploy service `frontend` (domain beyondthecourt.cloud), verifikasi /api/v1/health dan login.
- 2026-12-08: Production frontend: halaman tampil (HTTPS valid) tetapi semua `/api/*` 404. Diagnosis (owner, docker exec): runtime env benar, backend 200 dari container frontend, tetapi `routes-manifest.json` berisi destination `/api/:path*` (env kosong saat build + `??`). Perbaikan kode: `next.config.ts` pakai `?.trim() ||`; `build-frontend.mjs` memakai default host internal EasyPanel bila `BACKEND_INTERNAL_URL` kosong pada build Linux/production (prefix env di Build Command ternyata tetap 404). Diuji lokal: env kosong + NODE_ENV=production → destination `http://hipmi-padel_backend:4000/api/:path*`; tanpa NODE_ENV di Windows → `localhost:4000`. Konfigurasi: Build Command frontend `BACKEND_INTERNAL_URL=http://hipmi-padel_backend:4000 npm run build:frontend`. Juga: IP gateway tunnel dev pindah ke 172.18.0.4 (diperbaiki); mise musl dipasang ulang di container EasyPanel.
- 2026-12-08 09:31 UTC: Production `https://beyondthecourt.cloud` LIVE (event DRAFT): container frontend baru (commit `69d3886`) dengan rewrite `http://hipmi-padel_backend:4000/api/:path*`; `GET /api/v1/health` → 200 `{"data":{"status":"ok"}}` dari luar. Berikutnya: owner login admin, isi data acara; launch gates (rotasi secret yang pernah ditempel di chat, backup volume, dll.) tetap terbuka.
- 2026-12-08: Footer: contact person WhatsApp "Noval · 0818-0715-5638" (`https://wa.me/6281807155638`, ikon MessageCircle) di depan email/IG/LinkedIn (`site-footer.tsx`). tsc + eslint OK; screenshot Edge 1280/360 OK. Perlu push + deploy `frontend` saja.
- 2026-12-08: OWN-1208-1/2/3 (batalkan + hapus permanen terbatas peserta; laporan berita acara, keuangan, daftar hadir & rekap peserta, rekap benefit & tamu dalam bentuk halaman cetak + CSV; verifikasi email konfirmasi pendaftaran) disusun sebagai rencana di IMPLEMENTATION_PLAN.md atas permintaan owner ("di plan aja"). Status NOT_STARTED; tidak ada perubahan kode yang tertinggal di repo (draft awal dikembalikan). Email konfirmasi pendaftaran sudah ada di kode (`REGISTRATION_CONFIRMATION`), belum diverifikasi di production.
- 2026-12-08: OWN-1208-3 diuji lokal. Pendaftaran Fun Match belum bayar dibuat lewat `RegistrationService.create` di DB test lokal (disposable). Outbox `REGISTRATION_CONFIRMATION` dirender oleh `EmailRenderer`, lalu dikirim via SMTP ke alamat yang diminta owner (sekali kirim, di luar allowlist, `.env` tidak diubah) → SENT, subjek "Pendaftaran REG-… diterima — selesaikan pembayaran". Nomor pendaftaran ada di subjek, baris "Nomor pendaftaran", footer dan versi teks. Data uji dihapus. Tes `payments.integration.test.ts` ditambah assert nomor pendaftaran di HTML + teks; `npx vitest run tests/payments.integration.test.ts tests/registrations.integration.test.ts` → 17/17 lulus. Sisa: verifikasi di production setelah publish.
- 2026-12-09: Laporan owner "email QR tidak terkirim" di production: query read-only owner pada EmailOutbox menunjukkan semua email (konfirmasi, penolakan, tiket, kirim ulang) SENT, 1 percobaan, tanpa error. Penyebabnya email tiket masuk folder Spam Gmail penerima, bukan bug kode atau SMTP. Usulan mitigasi (belum dikerjakan): catatan "cek folder Spam" di email konfirmasi dan halaman status, serta email domain sendiri dengan SPF/DKIM/DMARC (perlu keputusan owner). Tunnel dev: IP postgres berubah ke 172.18.0.5 (belum diperbarui).
- 2026-12-09: Catatan "cek folder Spam/Promosi" ditambahkan: halaman sukses daftar (`registration-form.tsx`), halaman status/tiket di baris Email (`ticket-status.tsx`), dan footer + versi teks email konfirmasi (`email-renderer.ts`, minta tandai "Bukan spam" agar email tiket masuk Kotak Masuk). tsc frontend/backend + eslint OK; frontend vitest 26/26; backend `payments` + `registrations` integration 17/17 (PostgreSQL lokal 5433 dinyalakan dulu dengan pg_ctl sesuai docs/LOCAL_DATABASE.md). Cek visual halaman belum dilakukan. OWN-1208-3 DONE: query read-only owner di production menunjukkan `REGISTRATION_CONFIRMATION` SENT untuk setiap pendaftaran. Perlu push + deploy `backend` dan `frontend`.
- 2026-12-09: OWN-1208-1 DONE (kode + tes). `ParticipantService.cancel/remove` + `adminActionsOf` (participants.ts), route `POST /api/v1/admin/participants/:id/cancel` dan `/:id/delete` (body `{reason}`, ADMIN/DEVELOPER, CSRF, 409 `ALREADY_CANCELLED`/`ALREADY_CHECKED_IN`/`HAS_PAYMENT_RECORDS`), detail peserta + `cancellation` dan `actions`, `server.ts` memberi storage. Panel Peserta: bagian "Tindakan admin" dengan dialog alasan; hapus permanen wajib mengetik no. registrasi. Tes `check-in.integration.test.ts` 11/11 (2 tes baru: batal peserta lunas → tiket REVOKED, QR ditolak, slot kembali, attempt tetap PAID/refund; tolak batal setelah check-in; hapus peserta belum bayar → baris + 3 file hilang, audit tanpa PII; HTTP 401/403/422/409/404). Frontend tsc + eslint + vitest 26/26. Cek visual panel belum (tunnel dev terputus).
- 2026-12-09: OWN-1209-1 DONE (kode + tes). `slotHoldingWhere()` = CONFIRMED, NEEDS_REVIEW, atau PENDING dengan attempt `PENDING_VERIFICATION` (formulir saja tidak memakan slot). `uploadProof` mengunci baris Category lalu menolak `CATEGORY_FULL` bila slot habis (cek awal + cek ulang di dalam lock). `RegistrationStatusView.slots {left, full}`, dan `canUploadProof` false saat penuh. Halaman pembayaran menampilkan sisa slot atau peringatan "Jangan transfer". Teks "slot ditahan/aman" diganti (email konfirmasi, halaman sukses, status, admin). Tes: seluruh backend 114/114 (tes baru unggahan bersamaan untuk slot terakhir → tepat 1 diterima, penolakan bukti membuka slot), frontend 26/26, tsc + eslint OK.
- 2026-12-09: OWN-1209-2 DONE di kode. Env `ADMIN_NOTIFY_EMAILS` (daftar email divalidasi), enum `EmailKind.ADMIN_PAYMENT_NOTIFICATION` + migration `20261209020000_admin_payment_notification` (diterapkan ke DB test lokal saja; DB dev VPS menunggu izin owner + tunnel; production oleh owner). `uploadProof` membuat outbox `admin-proof:<proofId>` dalam transaksi yang sama; renderer mengirim ke semua alamat panitia, dilewati bila env kosong atau bukti sudah ditinjau; AllowlistTransport mendukung banyak penerima. Tes: backend 116/116 (tes notifikasi + allowlist multi-penerima + config), tsc + eslint OK, `npm run build:backend` + `build:frontend` OK.
- 2026-12-09: OWN-1208-2 DONE (kode + tes). Modul `backend/src/modules/reports/` (`ReportService.read()` + `csv(kind)`, `csv.ts`): `GET /api/v1/admin/reports` (JSON keempat laporan) dan `GET /api/v1/admin/reports/:kind.csv` (`participants`, `finance`, `benefits`, `guests`; lainnya 422), ADMIN/DEVELOPER, no-store, audit `REPORT_EXPORTED`. CSV: pemisah `;`, BOM UTF-8, CRLF, sel diawali `= + - @` tab/CR diberi `'`. Frontend: menu "Laporan" (`/admin/reports`, managerOnly), tab Berita acara / Laporan keuangan / Daftar hadir & rekap peserta / Rekap benefit & tamu, tombol Unduh CSV + Cetak / simpan PDF (`window.print()`, `body[data-print=report]`, `@page` A4, header tabel berulang, baris tidak terpotong). Catatan berita acara diketik di layar, ikut tercetak, tidak disimpan. Tes: backend 16 file 119/119 (unit CSV + integrasi laporan: tahap, pendapatan terverifikasi, refund, kehadiran, benefit, tamu, akses SCANNER 403/tanpa sesi 401, audit), frontend tsc + `npm run lint` + vitest 26/26, `npm run build:backend` + `build:frontend` OK (rute `/admin/reports` statis). Cek visual: Playwright dengan API tiruan (data TEST), layar 1280 px + PDF A4 media print untuk berita acara dan daftar hadir: rapi, tanpa tumpang-tindih. Batasan: penukaran benefit belum punya alur/UI (hanya schema), jadi rekap benefit kosong sampai fitur itu ada; nomor halaman bergantung opsi header/footer browser; belum dicek terhadap DB dev VPS (tunnel putus).
- 2026-12-09: Tunnel dev pulih (IP postgres 172.18.0.5; VPS diperbarui owner, `~/.ssh/config` laptop oleh agent atas permintaan owner; helper `started`, `prisma migrate status` terhubung ke `novara_hipmi_dev`). DB dev VPS tertinggal satu migration: `20261209020000_admin_payment_notification` (belum diterapkan, menunggu persetujuan eksplisit owner).
- 2026-12-09: Atas persetujuan owner, `prisma migrate deploy` ke DB dev VPS (`novara_hipmi_dev` @ 127.0.0.1:15432 via tunnel) menerapkan `20261209020000_admin_payment_notification`; `prisma migrate status`: "Database schema is up to date!". Production belum (dijalankan owner saat deploy).
- 2026-12-09: Laporan (OWN-1208-2) memakai banner resmi `frontend/public/assets/logos/header.jpeg` sebagai kop di keempat laporan (menggantikan teks kop; `next/image`, `.report-banner`, ikut tercetak tanpa opsi background). Judul laporan + waktu cetak tetap di bawah banner. Tes: frontend tsc + `npm run lint` + vitest 26/26, `build:frontend` OK. Cek visual Playwright (API tiruan, data TEST): layar 1280 + 390 dan PDF A4 media print daftar hadir: banner tampil penuh, tabel tidak bergeser.
- 2026-12-09: OWN-1209-3 DONE (kode + tes). Undo check-in peserta dan tamu (keputusan owner: admin kapan saja + scanner 5 menit untuk check-in miliknya; tolak bila benefit sudah diambil). Backend: `CheckInService.undo` (lock baris Ticket/Guest, hapus `Attendance`/`GuestAttendance`), `POST /api/v1/admin/check-in/undo` `{code, reason}` → 200 scan view / 403 `UNDO_NOT_ALLOWED` / 404 / 409 `NOT_CHECKED_IN` / 409 `BENEFIT_TAKEN` / 422, audit `CHECK_IN_UNDONE` (alasan + waktu & petugas asli). Kontrak `checkInUndoRequestSchema`, `SCANNER_UNDO_WINDOW_MINUTES`, `actions.canUndoCheckIn/undoCheckInBlockedReason`. Frontend: komponen bersama `undo-check-in-form.tsx` dipakai di scanner (kartu Masuk & Sudah check-in), detail Peserta (Tindakan admin) dan Guest list (ikon di baris tamu hadir); `canOfferUndo` mencerminkan aturan server. Tanpa migration. Tes: backend 16 file 121/121 (2 tes baru: aturan peran/5 menit, undo bersamaan → tepat 1, benefit, tamu, pembatalan pendaftaran setelah undo; HTTP 401/422/200/409/403/404 + audit), frontend 29/29 (unit `canOfferUndo`), tsc + `npm run lint` + `build:backend` + `build:frontend` OK. Cek visual Playwright (API tiruan, data TEST) 390 px: scanner Masuk → form alasan → Check-in dibatalkan, dialog Guest list.
- 2026-12-09: Rilis production (owner, dipandu agent): backend versi baru terdeploy dengan `ADMIN_NOTIFY_EMAILS` masih kosong; owner mereset password role `ridho` lewat Console `postgres` (`password`, nilai tidak dicatat; password lama terlupa) lalu `db:deploy` dari Console backend: "All migrations have been successfully applied", `db:status` "Database schema is up to date!" (6 migration). Berikutnya: isi `ADMIN_NOTIFY_EMAILS` → deploy ulang backend → deploy frontend → verifikasi.
- 2026-12-09: OWN-1209-4 DONE (kode + tes). Script `npm run purge:participants -w backend` (`backend/prisma/purge-participants.ts`, logika `backend/src/infrastructure/participant-purge.ts`) untuk reset semua data peserta & tamu sebelum launch (keputusan owner: semua peserta termasuk lunas, semua tamu, audit log disimpan). Pratinjau default; hapus hanya dengan `PURGE_EXECUTE=1` + frasa `HAPUS <n> PESERTA <m> TAMU`; transaksi berkunci yang batal bila data berubah; audit `PARTICIPANT_DATA_PURGED`; file bukti dihapus setelah commit; DB dev VPS bersama ditolak. Tanpa migration. Belum dijalankan di production (menunggu owner: backup → deploy backend → pratinjau → hapus).
