# Current Handoff — HIPMI Padel × Novara

- **Last updated:** 2026-12-09, Asia/Jakarta
- **Last agent:** Claude Code
- **Branch:** `main`; commit awal disiapkan untuk remote `origin` https://github.com/wholelottarido/novara-hipmi.git (2026-12-06)
- **Current phase:** Fondasi Fase 1–4 selesai; siap masuk Fase 5 (registrasi)
- **Status:** IN_PROGRESS — Ringkasan (F08-T01), Peserta & Tiket (F08-T02), scanner (F09-T01) DONE 2026-12-07; OWN-1207-2 benefit bersama + prizepool DONE; OWN-1207-12 jadwal + countdown DONE; OWN-1207-1 rename BREAK THE COURT: VOLUME 1 DONE; berikutnya berikutnya penukaran benefit (F09-T03) / CSV (F09-T04)

## Terbaru 2026-12-09

- Selesai di kode + tes (belum di-push/deploy): OWN-1209-3 undo check-in peserta & tamu (admin kapan saja, scanner 5 menit untuk miliknya, ditolak bila benefit diambil; tanpa migration), banner `header.jpeg` di laporan, OWN-1208-1 batalkan/hapus permanen terbatas peserta, OWN-1208-3 email konfirmasi dengan no. registrasi, OWN-1209-1 slot dihitung saat bukti diunggah/lunas, OWN-1209-2 email notifikasi panitia saat bukti masuk (env `ADMIN_NOTIFY_EMAILS`), OWN-1208-2 menu Laporan (`/admin/reports`, cetak/PDF + CSV), catatan cek folder Spam.
- Tes terakhir: backend 121/121 (16 file, DB test lokal 5433), frontend vitest 29/29, `npm run lint` + tsc OK, `build:backend` + `build:frontend` OK.
- Migration baru `20261209020000_admin_payment_notification` (enum `EmailKind`): sudah di DB test lokal dan DB dev VPS (2026-12-09); production SUDAH diterapkan 2026-12-09 (owner, `db:deploy` via Console backend, schema up to date; password role `ridho` direset owner, tidak dicatat). Sisa rilis: isi `ADMIN_NOTIFY_EMAILS` → deploy ulang backend → deploy frontend → verifikasi (DEPLOYMENT_GUIDE "Rilis 2026-12-09" langkah 5–7).
- Deploy production 2026-12-09:
  - Backend baru sudah terdeploy, migration production sudah diterapkan.
  - Frontend sempat gagal: build 04:42 UTC macet karena restart serentak semua container, lalu Railpack mengunduh `mise` varian glibc ke container EasyPanel yang berbasis Alpine.
  - Owner mengganti binary `mise` dengan varian musl (checksum diverifikasi), lalu build frontend lolos 06:29 UTC. Detail di DEPLOYMENT_GUIDE "Catatan sementara: Mise".
  - Belum dikonfirmasi owner: deploy frontend hijau, `ADMIN_NOTIFY_EMAILS` diisi + backend dideploy ulang, verifikasi production.
- OWN-1209-4 DONE di kode (belum di-push/deploy): `npm run purge:participants -w backend` reset semua peserta + tamu sebelum launch.
  - Keputusan owner: termasuk yang lunas; audit log disimpan.
  - Pratinjau secara default; hapus hanya dengan `PURGE_EXECUTE=1` + frasa jumlah.
  - Tes 123/123, lint + tsc OK.
  - Cara pakai: DEPLOYMENT_GUIDE "Reset data peserta & tamu sebelum launch". Dijalankan owner setelah backup; ikut deploy backend yang sama dengan pengisian `ADMIN_NOTIFY_EMAILS`.
  - Deploy backend commit `ff68d7d` gagal 08:23 UTC (`frontend grpc server closed unexpectedly`; dugaan RAM habis). Owner memilih jalur SQL langsung: `backend/prisma/purge-participants.sql` (psql di Console `postgres`; COMMIT manual). Sudah diuji di DB test dengan ROLLBACK.
- Tunnel dev pulih 2026-12-09 (IP postgres 172.18.0.5 di VPS + `~/.ssh/config`; helper `started`, Prisma terhubung ke `novara_hipmi_dev`). Migration `20261209020000_admin_payment_notification` diterapkan ke DB dev 2026-12-09 (izin owner); schema dev up to date.
- Batasan: penukaran benefit belum punya alur/UI, jadi rekap benefit di laporan kosong sampai fitur itu ada.
- Tindakan berikutnya: owner commit/push → tambah `ADMIN_NOTIFY_EMAILS` di env backend EasyPanel → `db:deploy` production → deploy backend → deploy frontend → uji pendaftaran (TEST) + unggah bukti + cek email panitia, lalu hapus data uji lewat fitur OWN-1208-1.

## Terbaru 2026-12-08

- OWN-1207-3 kontak footer DONE (dengan ikon). F12-T01/T02 IN_PROGRESS: konfigurasi `backend` + `frontend` normal ditulis di DEPLOYMENT_GUIDE.md, script `build:backend`/`start:backend` ditambahkan, belum dideploy.
- Harga anggota HIPMI PT UNJ (`Category.memberPriceIdr`, migration `20261208040000_member_price`) DONE 2026-12-08; diterapkan ke DB dev VPS.
- Nama acara: **HIPMI BEYOND THE COURT** (2026-12-08) di situs/bootstrap; banner email inline `backend/assets/email-header.jpg`. SMTP Gmail novaraprojectid.hub teruji. `Event.title` DB dev diganti jadi "HIPMI BEYOND THE COURT" 2026-12-08 atas permintaan owner (1 baris, slug `hipmi-padel-demo`). `npm run build:backend` + `build:frontend` (Client Review Mode: OFF) lulus. Berikutnya: owner commit+push, lalu deploy production per DEPLOYMENT_GUIDE "Panduan langkah demi langkah" langkah 0–7 (dikerjakan owner di EasyPanel).
- Venue: detail alamat + link Google Maps (nama venue bisa diklik ke Maps) DONE 2026-12-08, tanpa migration; diisi admin di Pengaturan acara → Jadwal.
- No. WA peserta + syarat follow IG (screenshot) + grup WA setelah verifikasi: kode DONE 2026-12-08, migration diterapkan ke DB dev VPS 2026-12-08 (izin owner).
- Biaya admin per pendaftaran DONE 2026-12-08 (diatur di Pengaturan acara; tampil di langkah Periksa/Bayar + /tiket; nilai di DB dev belum diisi).
- Bootstrap production DONE (kode + tes lokal): `npm run bootstrap:production -w backend`, belum pernah dijalankan ke production.
- Tindakan berikutnya: owner commit/push, lalu menjalankan "Panduan langkah demi langkah (owner)" di DEPLOYMENT_GUIDE.md (langkah 0–7); agent mendampingi tanpa mengakses production.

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

## Scanner check-in + Peserta (DONE 2026-12-07)

- `/admin/scanner` (semua role panitia): kamera → `POST /api/v1/admin/check-in/scan` (lihat dulu) → tombol "Catat check-in" → `/confirm`. Kode diketik (REG-…/TAMU-…) dan tamu wajib catatan identitas. Kamera butuh HTTPS atau localhost. Tombol "Kamera depan/belakang" muncul bila perangkat punya >1 kamera (video depan dicerminkan).
- `/admin/participants` (ADMIN/DEVELOPER): statistik, kuota, cari/filter, detail (pembayaran, tiket, check-in, email), kirim ulang tiket.
- Uji di VPS dev hanya lookup (tanpa check-in nyata); konfirmasi check-in diuji di DB test. Gmail pengirim = eridholim69@gmail.com (sudah di `.env`).

## Logo header/footer (OWN-1207-4, DONE 2026-12-07)

- Background 4 logo dihapus dengan script Python (PIL/scipy) → `frontend/public/assets/logos/transparent/` (asli tetap di folder `logos/`); Novara diperkecil ke 256 px webp. Daftar & urutan logo di `frontend/src/lib/brand.ts`, komponen `components/landing/brand-logos.tsx` (logo putih diberi garis tipis di latar terang, Skitraw dibalik warnanya di latar gelap).
- Header: 4 logo + "BREAK THE COURT: VOLUME 1" + "HIPMI PT UNJ / 2026" (mobile: logo di atas, nama satu baris). Footer: nama sama, "Presented by:" 4 logo, "Powered by:" Novara di sisi kanan. Dicek Edge 1440/1280/1024/768/390/360 tanpa tumpang tindih/overflow/error.
- Logo HIPMI Jaya berasal dari file 225 px: hasil potongan agak kasar; minta file resolusi lebih tinggi bila ada. Admin panel masih memakai mark lama.
- Insiden: script agent sempat mengosongkan `frontend/src/app/globals.css`; dipulihkan dari checkpoint Claude Code 17:08 (sudah memuat semua perubahan sebelumnya) lalu CSS logo diterapkan ulang. Tidak ada perubahan lain yang hilang.

## Jadwal acara + countdown (OWN-1207-12, DONE 2026-12-07)

- Pengaturan acara → kartu "Jadwal acara": tanggal, jam mulai/selesai, venue, technical meeting (WIB) + switch "Jadwal sudah final". Selama belum final, landing/tiket/email memberi catatan "Jadwal dapat berubah".
- Landing: section "Save the date" (setelah band kuning) dengan countdown; hero, band, FAQ technical meeting memakai jadwal. Preview mode (tanpa backend) memakai placeholder 12 Des 2026 15.00–21.00 dari `frontend/src/lib/event-schedule.ts`.
- VPS dev: jadwal 12 Des 2026 15.00–21.00 WIB, belum final, venue kosong (TBA), technical meeting 11 Des 2026 19.00 — sudah tersimpan saat agent memeriksa (diisi dari browser owner, bukan oleh agent). Sebelumnya semua kosong (TBA). Harga Fun Match 150.000 → 175.000 (permintaan owner; peserta lama tetap snapshot harga lama).
- Belum diverifikasi di browser: kartu e-ticket & email (dicakup tes integrasi); perlu dicek dengan registrasi uji.
- Technical meeting tampil di section "Save the date", e-ticket, Tiket Saya, FAQ, email konfirmasi & tiket QR (tidak di undangan tamu).

## Rename BREAK THE COURT: VOLUME 1 (OWN-1207-1, DONE 2026-12-07)

- Hero h1 tiga baris "Break / the / Court" + tag pilox "Vol. 1" (font Permanent Marker, Apache 2.0, via `next/font`; animasi semprot, nonaktif saat reduced motion) di samping COURT sesuai arahan owner; tagline Play · Connect · Compete di tag foto, metadata situs & Tiket Saya dari `frontend/src/lib/brand.ts`.
- Nama di tiket/email/halaman daftar = `Event.title`, kini bisa diedit di Pengaturan acara → "Nama & jadwal acara". VPS dev: "HIPMI PT UNJ" → "BREAK THE COURT: VOLUME 1" (via UI admin). Seed demo memakai nama baru + jadwal placeholder.
- Wordmark "HIPMI PADEL" di header/footer/email tetap (menunggu logo OWN-1207-4).

## Benefit bersama + prizepool Mini Tournament (OWN-1207-2, DONE 2026-12-07)

- Pengaturan acara punya kartu "Benefit & prizepool": satu daftar benefit untuk kedua kategori + teks prizepool yang hanya tampil di Mini Tournament (kartu landing dan halaman daftar). Editor benefit per kategori dihapus.
- Tanpa migrasi: disimpan di `Event.publishedContent` + disinkronkan ke `CategoryBenefit` semua kategori (dasar penukaran benefit F09-T03).
- VPS dev sudah diisi sesuai poster (permintaan owner): 4 benefit (Free Sewa Raket & Bola Padel, Free Snack & Drink, Exclusive Merchandise, Business & Campus Networking) + prizepool "Rp1.500.000 + Medali". Nilai sebelumnya: Mini Tournament benefit "Prizepool" ×3 (kini nonaktif). Harga Fun Match di dev masih Rp150.000; poster Rp175.000 — belum diubah, tunggu konfirmasi owner.

## Ringkasan admin (DONE 2026-12-07)

- `/admin` kini dashboard: Perlu tindakan, pendapatan terverifikasi, kuota, kehadiran, pendaftar terbaru. Akun SCANNER hanya melihat kehadiran.

## Menu Tiket (DONE 2026-12-07)

- `/admin/tickets` (ADMIN/DEVELOPER): status pengiriman email tiket, Kirim ulang, Terbitkan ulang QR (alasan wajib, QR lama langsung tidak berlaku; tidak bisa setelah check-in). Tanggal technical meeting (`Event.technicalMeetingAt`) belum punya input di admin → peringatan H-3 hanya menampilkan "belum diatur".

## Undangan tamu (DONE 2026-12-07)

- Guest list: email opsional → undangan QR otomatis; tombol amplop = kirim ulang / ganti email (QR baru). Migrasi `20261207060000_guest_invitation` sudah di VPS dev.
- Perhatian lingkungan: dua `tsx watch` backend berjalan (EADDRINUSE saat reload); RAM bebas sempat 0,5 GB.

## Email (DONE 2026-12-07, SMTP belum diisi)

- Worker antrean email jalan bersama backend. `EMAIL_PROVIDER=dev_outbox` → pratinjau HTML di `backend/.private-uploads/outbox-preview/`. Untuk kirim nyata: `EMAIL_PROVIDER=smtp` + `SMTP_USER`/`SMTP_PASS` (Gmail App Password) + `EMAIL_FROM` + `EMAIL_DEV_ALLOWLIST` di `.env` privat.
- Jenis email: konfirmasi pendaftaran, bukti ditolak, tiket QR.

## Tiket QR + Tiket saya (DONE 2026-12-07)

- Tiket terbit otomatis saat admin menyetujui pembayaran; peserta melihat QR di `/tiket` (unduh PNG/cetak). Isi QR `HPT1.<token>`; scanner nanti mencocokkan SHA-256 token dengan `Ticket.tokenHash`.
- `/tiket`: masuk dengan nomor pendaftaran + email (bukan tautan). Rate limit per IP & nomor.
- Env backend production: `TICKET_ENCRYPTION_KEY` wajib (lihat DEPLOYMENT_GUIDE).
- Dependensi baru `qrcode` (lockfile diperbarui via `--package-lock-only` karena bug npm).

## Keputusan owner 2026-12-07 (DONE)

- Formulir pendaftaran: langkah **Bayar** (instruksi + unggah bukti) sebelum Selesai; `/tiket` tetap untuk bayar nanti.

- Tamu yang sudah check-in bisa dihapus (attendance ikut terhapus; jejak di audit).
- Pembayaran disetujui bisa dibatalkan → ditolak (`/admin/payments` → Detail → "Batalkan persetujuan", alasan wajib); registrasi kembali menunggu pembayaran.
- QRIS statis panitia: sesi DEVELOPER → Metode pembayaran → "QRIS resmi" (gambar PNG/JPG ≤2 MB + nama merchant, password developer). Peserta memilih Transfer bank / QRIS. Publikasi butuh rekening atau QRIS.
- VPS dev: rekening & QRIS kosong (uji agent dipulihkan); acara PUBLISHED (owner).

## Pembayaran manual F06 + hapus tamu (DONE 2026-12-07)

- Developer: `/admin/settings/payment` → "Rekening resmi" (konfirmasi password developer, scope `payment-bank:change`). Acara MANUAL tidak bisa dipublikasikan tanpa rekening.
- Peserta: `/tiket` → instruksi transfer + unggah bukti (PNG/JPG/PDF ≤5 MB, cek magic bytes) → status verifikasi/ditolak (alasan) → unggah ulang.
- Admin/Developer: menu **Verifikasi pembayaran** (`/admin/payments`) → tinjau bukti, setujui (referensi mutasi unik) / tolak (alasan). Setuju → registrasi CONFIRMED (tiket QR belum ada: F07). Email hanya diantrikan di `EmailOutbox` (belum ada pengirim).
- Guest list: hapus tamu belum check-in.
- File bukti: `backend/.private-uploads/proofs/` (gitignored; di production perlu volume persisten + backup terpisah).
- VPS dev saat ini: acara PUBLISHED oleh owner (Tournament Rp350.000/10, Fun Match Rp150.000/20), **rekening kosong** (peserta melihat "instruksi sedang disiapkan"); registrasi uji `REG-7U4BKY23` CONFIRMED.

## F05-T02/T03/T04 Pendaftaran (DONE 2026-12-07)

- Peserta: `/register/tournament|fun-match` (formulir bila kategori `open`) → sukses menampilkan nomor REG, total, batas bayar, tautan pribadi `/tiket#akses=…` (tidak ada email otomatis — F07-T03). `/tiket` = status privat via cookie.
- API: `/api/v1/registrations` (lihat API_DOCUMENTATION.md). Reservasi atomik via `FOR UPDATE`; slot terisi = `slotHoldingWhere`.
- VPS dev: 4 registrasi uji PENDING ("Uji …", `@example.test`; 1 Tournament, 3 Fun Match); acara DRAFT; kuota kategori = slot ditahan (Tournament 1, Fun Match 3) karena kuota tidak boleh < terisi.

## Tugas owner berikutnya (dicatat 2026-12-07)

- Lihat IMPLEMENTATION_PLAN.md "Owner input 2026-12-07": rename BEYOND THE COURT, benefit sama + prizepool Tournament, kontak footer, logo (menunggu upload ke `frontend/public/logos/`; owner menulis "publics").
- Hari ini (2026-12-07) fokus owner: formulir pendaftaran (F05-T02/T03/T04).

## F08-T03 + F05-T01 Pengaturan acara & kartu landing (DONE 2026-12-06)

- Admin: `/admin/settings/event` (ADMIN/DEVELOPER). API `/api/v1/admin/event-settings`, publik `/api/v1/public/event`. Status pendaftaran dihitung server (DRAFT → TBA di landing).
- Landing membaca API tanpa cache (`no-store`) agar penutupan/slot penuh langsung terlihat.
- VPS dev: acara DRAFT, kategori kosong/nonaktif (dipulihkan setelah uji); Tournament `teamSize` = 2.
- Berikutnya: F05-T02 formulir (pakai `teamSize`, harga & mode snapshot), F05-T03 reservasi atomik memakai definisi "terisi" yang sama dengan `usedSlots`.

## F09-T02 Guest list (DONE 2026-12-06)

- `/admin/guests` + API `/api/v1/admin/guests` (list/cari/filter, tambah, check-in sekali dengan catatan identitas). Lihat API_DOCUMENTATION.md.
- VPS dev berisi 3 tamu "(demo)" yang sudah check-in (data uji).
- Menu "Segera" lain (Peserta, Verifikasi pembayaran, Tiket, Scanner) butuh data pendaftaran/pembayaran/tiket: mulai dari F05-T02/T03.

## F10-T01 step-up re-auth (DONE 2026-12-06)

- `POST /api/v1/admin/settings/payment/reauth` → grant 5 menit, sekali pakai, akun + IP hash + scope `payment-mode:change`; `StepUpService.consume()` siap dipakai PATCH di F10-T02 (403 `STEP_UP_REQUIRED` bila tidak valid).
- File: `backend/src/modules/step-up/{step-up,step-up-http}.ts`, `tests/step-up.test.ts`, `tests/support/memory-step-up.ts`, integrasi di `tests/prisma-auth.integration.test.ts`, contracts.
- F10-T02 DONE: `PATCH /api/v1/admin/settings/payment` (grant dikonsumsi di dalam transaksi + versi optimistik + audit) dan UI kartu radio + alasan + dialog password developer.

## SSH tunnel otomatis (DB_TUNNEL_SETUP.md) — DONE

- Aturan ada di AGENTS.md §3 / CLAUDE.md "Database tunnel". Helper: `powershell -NoProfile -File .\scripts\ensure-db-tunnel.ps1`.
- Setup owner §1–3 selesai; alias `novara-db` + key di ssh-agent berfungsi (DBeaver Connected). Helper → `existing`; Prisma migrate status up to date; identitas `novara_dev@novara_hipmi_dev`.
- Terverifikasi: tanpa listener → helper `started`, lalu `existing`; tunnel bertahan setelah proses pemanggil selesai; Prisma migrate status up to date; backend login → 401 (DB terjangkau). Jalankan helper lewat tool PowerShell (Git Bash diblokir execution policy RemoteSigned; jangan bypass). Catatan: setelah reboot owner perlu `Start-Service ssh-agent` + `ssh-add` (key ber-passphrase) agar helper bisa reconnect.

## Aturan akses agent (wajib baca: AGENT_ACCESS.md)

- Semi-otonom, least privilege. DENY: DB production, root SSH, sudo bebas, Docker socket, kredensial di chat/repo, migrate reset/DROP/TRUNCATE. APPROVAL: apply migration ke VPS dev, DELETE/bulk update dev, `smoke:auth` ke VPS dev, perubahan infrastruktur, deploy, push.
- Preflight identitas koneksi wajib sebelum operasi tulis (sudah otomatis di seed/admin:create/smoke).
- Inventaris 2026-12-06: tunnel 15432 UP setelah dibuka owner (migrasi up to date; akun admin@dev.com dibuat atas izin owner), alias SSH `novara-vps-agent` + key belum ada, role DB khusus agent belum ada.
- Owner meng-override AGENT_ACCESS: minimum password 4 di semua target dev dan izin tulis DB VPS dev. `admin@dev.com` kini ada di Laragon lokal dan VPS dev.

## Database development VPS (2026-12-06)

- `DATABASE_URL` → `novara_dev@127.0.0.1:15432/novara_hipmi_dev` (SSH tunnel milik owner harus terbuka); `TEST_DATABASE_URL` → Laragon `hipmi_padel_test` (disposable, satu-satunya target integration test). Production `novara_hipmi` diblokir di semua tool.
- Guard terpusat `backend/src/infrastructure/database-target.ts` + `prisma.config.ts`: ke VPS dev pakai `db:status` / `db:deploy` / `db:seed` / `smoke:auth`; `db:migrate` (migrate dev) hanya untuk Laragon lokal.
- VPS dev: 2 migration ter-apply, seed demo DRAFT terpasang, **belum ada akun admin** (owner membuat via `admin:create` interaktif, lihat docs/LOCAL_DATABASE.md).
- `backend/.env` berisi dua baris `DATABASE_URL`; yang aktif baris terakhir (VPS).

## Akses admin per role (2026-12-06)

- `admin@dev.com` (akun DEVELOPER): password biasa → sesi **ADMIN** (operasional), password developer → sesi **DEVELOPER** (+ menu Metode pembayaran). Batas minimum password CLI 4 karakter (keputusan owner); akun hanya di DB lokal; nilai password tidak dicatat di repo.
- Role efektif disimpan di `AdminSession.role` (migration `20261206124752_admin_session_role`); semua otorisasi memakai role sesi. `GET /api/v1/admin/settings/payment` khusus DEVELOPER (ADMIN 403 + audit).
- Frontend: `AdminShell` + `lib/admin-nav.ts`; halaman `/admin/settings/payment` read-only. Mengganti mode = F10-T01/T02 (belum).

## Temuan database sebelum backend F05

Migration `init` belum punya CHECK constraint / unique index parsial: benefit sekali ambil, satu PaymentAttempt aktif per registrasi, satu PaymentProof PENDING per attempt, angka non-negatif, BenefitRedemption harus registrasi XOR tamu. Kerjakan migration tambahan + tes DB terlebih dahulu.

## Exact next steps

1. (Owner) Buat akun admin & developer dev di VPS dengan `admin:create` interaktif (password privat), lalu tinjau laporan sebelum F10-T01.
2. F10-T01: developer step-up re-auth (StepUpGrant, rate limit, kedaluwarsa, sekali pakai, audit).
2. Migration constraint database (lihat temuan di atas) + integration test di `hipmi_padel_test`.
2. F05-T01: endpoint publik event terpublikasi (`GET /api/v1/events/current`) + landing membaca harga/kuota/tanggal dari DB (tetap "menunggu konfirmasi" saat DRAFT).
3. F05-T02/T03: formulir Tournament/Fun Match + reservasi kuota transaksional.

## Do not redo or change

- Jangan membuat cluster PostgreSQL kedua atau memakai Docker; jangan arahkan migration/seed/tes ke production.
- Jangan kembalikan pola SSR `opacity:0` / percabangan `useReducedMotion()` di render pada primitive motion.
- Jangan mengarang data acara, bank, merchant, kontak atau email.
