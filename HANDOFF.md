# Current Handoff — HIPMI Padel × Novara

- **Last updated:** 2026-12-06, Asia/Jakarta
- **Last agent:** Claude Code
- **Branch:** `main`; commit awal disiapkan untuk remote `origin` https://github.com/wholelottarido/novara-hipmi.git (2026-12-06)
- **Current phase:** Fondasi Fase 1–4 selesai; siap masuk Fase 5 (registrasi)
- **Status:** IN_PROGRESS; build EasyPanel gagal (lockfile tanpa binary Linux + deteksi libc npm) → keduanya DIPERBAIKI & diuji di Linux (WSL); menunggu commit/push + update Install Command + deploy ulang owner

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

## Perbaikan build Linux (2026-12-06)

- Root cause `lightningcss.linux-x64-gnu.node`: lockfile hanya berisi binary win32. Lockfile dibuat ulang dari salinan bersih (tanpa perubahan versi aplikasi); tes `frontend/tests/lockfile-natives.test.ts` menjaga regresi. **Jangan** regenerasi lockfile di atas node_modules.
- EasyPanel: Install `npm ci --include=dev --include=optional --libc=glibc --workspace @hipmi/contracts --workspace frontend --no-audit --no-fund`; Build `npm run build:frontend:preview`; Start `npm run start:frontend`.
- Deploy ulang kedua masih gagal karena npm di builder tidak bisa mendeteksi libc dari `/usr/bin/ldd` → paket glibc dilewati diam-diam. `--libc=glibc` memperbaikinya (direproduksi & diverifikasi di WSL). Baca baris `[native-preflight]` di log build untuk diagnosis.
- Deploy ke-3: semua binary terpasang, tetapi worker PostCSS Turbopack gagal memuat `lightningcss.linux-x64-gnu.node` (error dlopen asli tertelan → "Cannot find module"). Instrumentasi `scripts/native-debug.cjs` (preload via NODE_OPTIONS oleh `build-frontend.mjs`) mencetak error asli + memori. Penyebab final PENDING sampai log deploy berikutnya.
- Env service tidak sampai ke `next build` di Railpack (pesan telemetry tetap muncul) → flag preview dipaksa di Build Command.
- Mise: owner mengganti binary `mise-2026.1.3` glibc → musl di container EasyPanel (perbaikan sementara, di luar repo).
- WSL Ubuntu punya Node 24.11.1 di `~/.local/node-v24.11.1-linux-x64` untuk uji Linux tanpa Docker (skrip uji ada di riwayat sesi; salinan uji di `~/hipmi-old`, `~/hipmi-new`).

## Temuan database sebelum backend F05

Migration `init` belum punya CHECK constraint / unique index parsial: benefit sekali ambil, satu PaymentAttempt aktif per registrasi, satu PaymentProof PENDING per attempt, angka non-negatif, BenefitRedemption harus registrasi XOR tamu. Kerjakan migration tambahan + tes DB terlebih dahulu.

## Exact next steps

1. (Owner) Commit + push `scripts/` + dokumen, Deploy ulang tanpa mengubah perintah EasyPanel, kirim semua baris `[native-preflight]` dan `[native-debug]` dari log build.
2. Migration constraint database (lihat temuan di atas) + integration test di `hipmi_padel_test`.
2. F05-T01: endpoint publik event terpublikasi (`GET /api/v1/events/current`) + landing membaca harga/kuota/tanggal dari DB (tetap "menunggu konfirmasi" saat DRAFT).
3. F05-T02/T03: formulir Tournament/Fun Match + reservasi kuota transaksional.

## Do not redo or change

- Jangan membuat cluster PostgreSQL kedua atau memakai Docker; jangan arahkan migration/seed/tes ke production.
- Jangan kembalikan pola SSR `opacity:0` / percabangan `useReducedMotion()` di render pada primitive motion.
- Jangan mengarang data acara, bank, merchant, kontak atau email.
