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
