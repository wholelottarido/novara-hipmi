# Current Handoff — HIPMI Padel × Novara

- **Last updated:** 2026-12-06, Asia/Jakarta
- **Last agent:** Claude Code
- **Branch:** `main`; commit awal disiapkan untuk remote `origin` https://github.com/wholelottarido/novara-hipmi.git (2026-12-06)
- **Current phase:** Fondasi Fase 1–4 selesai; siap masuk Fase 5 (registrasi)
- **Status:** IN_PROGRESS; frontend-preview SIAP DEPLOY (diuji di salinan bersih), menunggu owner men-deploy di EasyPanel

## Completed and verified

- F01 monorepo/aset; F02 PostgreSQL 18.7 native Laragon (127.0.0.1:5433), schema, migration `20261206060112_init` (dev + test), seed draft aman.
- F03 middleware; admin auth (`/api/v1/admin/auth/{login,session,logout}`) dengan cookie HttpOnly/SameSite=Strict, CSRF, origin guard, rate limit, audit; `requireAdmin(...roles)`; CLI `admin:create`.
- F04-T03 primitive UI (`frontend/src/components/ui/`): Button, TextField, PasswordField, Alert, StatusPill, Skeleton, Dialog.
- `/admin/login` dan `/admin` (gate sesi, shell sidebar, logout dialog) — login E2E nyata ke PostgreSQL lulus di browser.
- Landing Option B lengkap (DESIGN.md §3), `/tiket`, favicon, motion tanpa hydration mismatch.
- Root lint, typecheck, build PASS; 33 tes PASS (frontend 10, backend 21 termasuk integration DB, contracts 2).

## Lingkungan lokal

- Dev server: `npm run dev` (frontend http://localhost:3001, backend http://localhost:4000) — sedang berjalan saat handoff ini.
- PostgreSQL tidak auto-start setelah reboot: lihat perintah `pg_ctl` di `docs/LOCAL_DATABASE.md`.
- Rahasia lokal ada di `C:\laragon\data\postgresql-18-secrets\` (superuser, hipmi_dev, password admin lokal `admin@hipmi-padel.local`). `backend/.env` privat dan diabaikan Git. Jangan cetak/commit isinya.
- Jalankan Vitest dari `C:\Users\...` (huruf drive besar); dari `c:\` Vitest 4 gagal menemukan runner.
- Di Windows, menghentikan shell `npm run dev` belum tentu mematikan proses node anak; cek port 3001/4000 sebelum restart.
- Node aktif 24.7.0 (< 24.11 yang diminta `engines`); semua cek tetap lulus.

## Scroll animation (2026-12-06)

- Varian `Reveal` (`rise`/`stagger`/`clip`/`lines`) + `SplitLines` di `frontend/src/components/motion/motion-primitives.tsx`. Jangan clip elemen yang diamati IntersectionObserver (clip gambar di dalamnya).

## Aset foto (2026-12-06)

- Hero kini foto tanpa wajah (art direction desktop/mobile), About memakai 3 foto pilihan owner, kartu kategori berfoto. Kontras teks hero terukur ≥5.9:1.
- 24 foto kurasi di `frontend/public/assets/photos/` (+ `PHOTO_MANIFEST.json`), 13 ikon di `icons/external/` (+ `LICENSES.md`).
- Library 228 foto di `asset-library/photos/` hanya ada di workstation ini (gitignored); pulihkan dengan `node asset-library/download.mjs`.
- Kandidat video padel tercatat di `ASSET_SOURCES.md` (belum diunduh).

## Landing (update terakhir 2026-12-06)

- Copy resmi (TBA / coming soon), judul section besar (`--size-section-title`), eyebrow bernomor dihapus, paragraf About bergaya Gen Z, hero foto tanpa wajah, CTA memakai foto backhand. Keputusan owner tercatat di DESIGN.md §3.

## Frontend preview / deployment (2026-12-06)

- Builder: EasyPanel **Railpack** dari root repo; **tanpa Docker** (keputusan owner). Konfigurasi siap salin: `DEPLOYMENT_GUIDE.md` (service `frontend-preview`, Build Path `/`, install workspace-scoped, `npm run build:frontend`, `npm run start:frontend`, env `NEXT_PUBLIC_PREVIEW_MODE=true`, `PORT=3000`, `RAILPACK_NODE_VERSION=24.11.1`, `NODE_OPTIONS=--max-old-space-size=1536`, target port 3000).
- `NEXT_PUBLIC_PREVIEW_MODE` dibaca saat build: ubah = Deploy ulang. Badge PREVIEW wajib muncul setelah deploy.
- Belum terbukti di Railpack Linux; agen tidak boleh deploy/mengubah EasyPanel tanpa izin.

## Temuan database sebelum backend F05

Migration `init` belum punya CHECK constraint / unique index parsial: benefit sekali ambil, satu PaymentAttempt aktif per registrasi, satu PaymentProof PENDING per attempt, angka non-negatif, BenefitRedemption harus registrasi XOR tamu. Kerjakan migration tambahan + tes DB terlebih dahulu.

## Exact next steps

1. (Owner) Deploy `frontend-preview` sesuai DEPLOYMENT_GUIDE §1–6 dan laporkan log bila gagal.
2. Migration constraint database (lihat temuan di atas) + integration test di `hipmi_padel_test`.
2. F05-T01: endpoint publik event terpublikasi (`GET /api/v1/events/current`) + landing membaca harga/kuota/tanggal dari DB (tetap "menunggu konfirmasi" saat DRAFT).
3. F05-T02/T03: formulir Tournament/Fun Match + reservasi kuota transaksional.

## Do not redo or change

- Jangan membuat cluster PostgreSQL kedua atau memakai Docker; jangan arahkan migration/seed/tes ke production.
- Jangan kembalikan pola SSR `opacity:0` / percabangan `useReducedMotion()` di render pada primitive motion.
- Jangan mengarang data acara, bank, merchant, kontak atau email.
