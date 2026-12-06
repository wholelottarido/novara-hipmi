# HIPMI Padel × Novara

Monorepo untuk website peserta dan dashboard panitia event HIPMI PT UNJ × Novara.

## Workspace

- `frontend/`: Next.js App Router pada `http://localhost:3001`.
- `backend/`: Express REST API pada `http://localhost:4000`.
- `packages/contracts/`: shared Zod/API contracts tanpa business logic.
- PostgreSQL development: `127.0.0.1:5433`, database `hipmi_padel_dev`.

## Prerequisites

- Node.js 24 LTS patch yang memenuhi `package.json` engines.
- npm dan PostgreSQL 18 native melalui Laragon untuk database lokal.
- Tidak diperlukan credential production untuk Fase 1–6.

## Setup

```powershell
npm install
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
npm run dev
```

Ganti seluruh placeholder pada file `.env` yang diabaikan Git. Ikuti `docs/LOCAL_DATABASE.md` untuk menyiapkan/menjalankan PostgreSQL 18 native pada Laragon (sudah terpasang di workstation ini; start manual setelah reboot). Akun admin dibuat dengan `npm run admin:create -w backend`. Jangan memakai production connection string.

## Quality commands

```powershell
npm run lint
npm run typecheck
npm run test:run
npm run build
```

## Cross-agent continuation

Sebelum bekerja, baca `AGENTS.md` atau `CLAUDE.md`, lalu `PROJECT_SPEC.md`, `DESIGN.md`, `IMPLEMENTATION_PLAN.md`, `IMPLEMENTATION_STATUS.md`, dan `HANDOFF.md`. Periksa Git sebelum menyentuh file. Setelah setiap subtask penting, update status dan handoff dengan hasil test aktual.

Development saat ini hanya lokal. Jangan mengakses atau mengubah VPS, PostgreSQL production, Midtrans live, rekening, email participant, atau DNS tanpa izin terpisah.

## Frontend preview (review klien)

- `npm run build:frontend` — build `@hipmi/contracts` lalu Next.js (tanpa backend/Prisma/database).
- `npm run start:frontend` — `next start -H 0.0.0.0`, port dari env `PORT`.
- `NEXT_PUBLIC_PREVIEW_MODE=true` (saat build) mengaktifkan Client Review Mode: tanpa backend, admin nonaktif, badge Preview, noindex/nofollow.
- Konfigurasi EasyPanel (Railpack, tanpa Docker): lihat `DEPLOYMENT_GUIDE.md`.

