# Implementation Plan — HIPMI Padel × Novara

**Status:** Approved on 2026-12-06 (Asia/Jakarta)  
**Architecture:** npm-workspace monorepo, Next.js frontend, Express.js backend, PostgreSQL 18  
**Execution rule:** Complete tasks in dependency order and update `IMPLEMENTATION_STATUS.md` plus `HANDOFF.md` after every meaningful subtask.

## Sources of truth

Latest explicit owner instruction takes priority, followed by `AGENTS.md`/`CLAUDE.md`, `PROJECT_SPEC.md`, `DESIGN.md`, this plan, source code and migrations, `IMPLEMENTATION_STATUS.md`, then `HANDOFF.md`.

## Phase task matrix

| ID | Task | Depends on | Acceptance criteria | Status |
|---|---|---|---|---|
| F01-T01 | Initialize Git and npm workspaces | — | Git exists on `main`; root scripts address frontend/backend/contracts | DONE |
| F01-T02 | Create cross-agent documentation | F01-T01 | Plan, status, handoff, Claude and operational docs exist with no secrets | DONE |
| F01-T03 | Align source specifications | F01-T02 | No active instruction says Next.js owns backend business logic or progress docs live in `docs/` | DONE |
| F01-T04 | Create frontend/backend foundation | F01-T01 | Both workspaces lint, typecheck, test and build | DONE |
| F01-T05 | Move and validate visual assets | F01-T01 | Asset manifest and all 69 included assets exist in `frontend/public/assets` | DONE |
| F02-T01 | Start native Laragon PostgreSQL 18 | F01-T04 | Loopback port 5433 healthcheck passes; dev/test DBs separated | DONE |
| F02-T02 | Define Prisma schema and constraints | F01-T04 | Schema covers all approved domains and `prisma validate` passes | DONE |
| F02-T03 | Create initial migration and fake seed | F02-T02 | Migration applies on disposable DB; seed contains no real participant/secret | DONE |
| F03-T01 | Backend middleware and typed errors | F01-T04 | Request IDs, redacted logs, security headers, validation and error envelope tested | DONE |
| F03-T02 | Admin sessions and password auth | F02-T03,F03-T01 | Login/logout/expiry/CSRF tests pass | DONE |
| F03-T03 | RBAC and audit foundation | F03-T02 | Anonymous and wrong-role direct API calls are rejected and audited where required | DONE |
| F04-T01 | Design tokens and responsive shells | F01-T04 | Option B public/admin shells work at five target widths | IN_PROGRESS |
| F04-T02 | Shared motion and state primitives | F04-T01 | Entrance, reveal, control feedback and reduced motion are demonstrable | IN_PROGRESS |
| F04-T03 | Accessible UI primitives | F04-T01 | Controls expose keyboard, focus, loading, error, success and disabled states | DONE |
| F05-T01 | Published event API and landing | F02-T03,F04-T03 | Landing renders server-backed published data without invented facts | DONE |
| F05-T02 | Tournament and Fun Match forms | F05-T01 | Category-specific validation and review work without participant accounts | DONE |
| F05-T03 | Atomic registration reservation | F05-T02 | Server snapshots price/provider and concurrent final slot has one winner | DONE |
| F05-T04 | Private participant access | F05-T03 | Token exchange creates scoped HttpOnly session and cleans URL | DONE |
| F06-T01 | Manual payment instructions | F05-T04 | Instructions use configured official details and block missing configuration | DONE |
| F06-T02 | Private proof upload/versioning | F06-T01 | PNG/JPEG/PDF magic bytes and size validated; unauthorized access denied | DONE |
| F06-T03 | Admin payment queue | F06-T02,F03-T03 | Authorized admin can inspect history and evidence safely | DONE |
| F06-T04 | Reject, resubmit and approve | F06-T03 | Rejection reason required; duplicate/racing decisions are safe | DONE |
| F07-T01 | Idempotent payment confirmation | F06-T04 | One confirmation creates at most one ticket and logical email | DONE |
| F07-T02 | QR ticket and private download | F07-T01 | Opaque QR is scannable and unavailable before paid | DONE |
| F07-T03 | Durable email outbox | F07-T01 | Failure does not roll back payment; retry and resend are idempotent/audited | DONE |
| F08-T01 | Admin dashboard and metrics | F05-T03,F06-T04 | Metrics come from DB and distinguish team/person/revenue states | DONE |
| F08-T02 | Participant/payment/ticket management | F08-T01 | Filter, search, pagination, details and state handling work | DONE |
| F08-T03 | Event/category settings | F03-T03,F08-T01 | Authorized configuration changes validate and audit provisional fields | DONE |
| F09-T01 | Mobile QR scanner/check-in | F07-T02,F03-T03 | Invalid/unpaid/revoked/duplicate/concurrent scans handled correctly | DONE |
| F09-T02 | Guest list and verified check-in | F09-T01 | Guest identity workflow creates one attendance record | DONE |
| F09-T03 | Benefit redemption | F09-T01 | Attendance and benefit remain separate; duplicate redemption prevented | NOT_STARTED |
| F09-T04 | Reports and CSV | F09-T03 | Authorized export is UTF-8 and formula-injection safe | NOT_STARTED |
| F10-T01 | Developer credential and step-up grant | F03-T03 | Wrong/expired/replayed/rate-limited re-auth is rejected | DONE |
| F10-T02 | Payment mode settings | F10-T01 | Atomic versioned change applies to new registrations only and writes audit | DONE |
| F10-T03 | Midtrans adapter and checkout | F10-T02 | Readiness guard blocks unready activation; browser callback cannot mark paid | NOT_STARTED |
| F10-T04 | Midtrans webhook reconciliation | F10-T03 | Invalid, mismatched, duplicate and out-of-order fixtures pass | NOT_STARTED |
| F11-T01 | Full automated regression suite | F10-T04 | Required unit, integration and E2E scenarios recorded with actual outcomes | NOT_STARTED |
| F11-T02 | Responsive, accessibility and visual QA | F04-T02,F11-T01 | Five viewport screenshots, keyboard and reduced-motion checks recorded | NOT_STARTED |
| F11-T03 | Security and performance pass | F11-T01 | High findings fixed; LCP/CLS profile and limitations recorded | NOT_STARTED |
| F12-T00 | Frontend client-review preview on EasyPanel | F04-T03 | `NEXT_PUBLIC_PREVIEW_MODE` works without backend; Railpack commands verified by clean-copy build/start; guide ready | DONE |
| F12-T01 | EasyPanel Railpack service configs (no Docker) | F11-T03 | Frontend and backend services build from repo root with workspace-scoped installs; no Dockerfile/registry/Actions | IN_PROGRESS |
| F12-T02 | EasyPanel deployment guide | F12-T01 | Same-origin routing, internal DB, upload volume and controlled migration documented | IN_PROGRESS |
| F12-T03 | Final handover and launch checklist | F12-T02 | Documentation matches source and all external launch gates are explicit | NOT_STARTED |

## Owner input 2026-12-07 (poster `docs/poster.jpeg`)

Fakta resmi dari poster (menggantikan nilai TBA terkait; tetap dapat diubah lewat admin):
- Nama acara: **BEYOND THE COURT** (HIPMI) — Padel Mini Tournament & Funmatch, "Open Registration".
- Pendaftaran 5–11 Desember 2026; pelaksanaan Jumat, 18 Desember 2026, 15.00–21.00 WIB; lokasi masih "[nama lapangan]" (TBA).
- 01 Mini Tournament: Rp350.000/tim; ganda campuran (1 putra + 1 putri); kategori beginner only; terbuka untuk anggota HIPMI PT & mahasiswa eksternal. Total prizepool Rp1.500.000 + medali (khusus Mini Tournament).
- 02 Funmatch: Rp175.000/orang; terbuka untuk umum, semua gender; beginner friendly; fun games & networking santai.
- Benefit kedua kategori sama: free sewa raket & bola padel, free snack & drink, exclusive merchandise, business & campus networking.
- Kuota: "slot terbatas" (angka belum diberikan).
- Kontak footer: email hipmiptunj2026@gmail.com, Instagram @hipmi_unj, LinkedIn HIPMI PT UNJ. Tagline "Pengusaha Pejuang, Pejuang Pengusaha".
- Catatan: poster disimpan owner di `docs/` (pengecualian aturan docs-only-UML atas keputusan owner).

| ID | Task | Dependencies | Acceptance | Status |
|---|---|---|---|---|
| OWN-1207-1 | Ganti nama acara menjadi **BREAK THE COURT: VOLUME 1** (keputusan owner 2026-12-07, menggantikan "BEYOND THE COURT"; dikerjakan setelah OWN-1207-12) | — | Hero, metadata, judul acara di tiket/email memakai nama baru | DONE (2026-12-07) |
| OWN-1207-2 | Benefit sama untuk kedua kategori; prizepool khusus Mini Tournament | F08-T03 | Admin dapat mengisi prizepool khusus Tournament; kartu menampilkan benefit + prizepool | DONE (2026-12-07) |
| OWN-1207-3 | Kontak footer sesuai poster | — | Email, Instagram, LinkedIn tampil di footer | DONE |
| OWN-1207-4 | Logo dari `frontend/public/logos/` (tunggu upload owner): hapus background, taruh di header di samping "HIPMI PADEL", hapus logo buatan | upload owner | Logo transparan di header desktop/mobile; mark lama dihapus | DONE (2026-12-07): 4 logo penyelenggara (HIPMI PT UNJ, HIPMI Jaya, HIPMI PT Jaya, Skitraw Youth Dept) di header + footer "Presented by", Novara "Powered by" |
| OWN-1207-5 | Hapus tamu (guest list) bila data salah | F09-T02 | Hanya tamu belum check-in; konfirmasi; audit; ADMIN/DEVELOPER | DONE |
| OWN-1207-6 | Tamu yang sudah check-in juga bisa dihapus (keputusan owner, menggantikan aturan OWN-1207-5) | OWN-1207-5 | Hapus tamu + attendance dalam satu transaksi; audit tanpa nama menyimpan waktu check-in | DONE |
| OWN-1207-7 | Batalkan persetujuan pembayaran → ditolak (koreksi kelalaian admin) | F06-T04 | Alasan wajib; attempt/bukti → REJECTED, registrasi → PENDING + hold baru, referensi mutasi dilepas, tiket dicabut bila ada, ditolak bila sudah check-in; audit | DONE |
| OWN-1207-8 | QRIS statis panitia sebagai opsi bayar kedua (selain transfer bank) | F06-T01 | Developer unggah gambar QRIS (step-up); peserta pilih Transfer/QRIS; bukti & verifikasi sama; publikasi butuh minimal satu saluran | DONE |
| OWN-1207-9 | Langkah pembayaran di formulir pendaftaran | F05-T02,F06-T02 | Formulir: Data → Periksa → Bayar (instruksi transfer/QRIS + unggah bukti) → Selesai | DONE |
| OWN-1207-10 | Tiket saya: buka dengan nomor pendaftaran (tanpa salin tautan) | F05-T04 | Nomor pendaftaran + email pendaftar (spesifikasi melarang akses dengan ID saja), rate limit per IP & per nomor, pesan generik; tautan tidak lagi ditampilkan di formulir | DONE |
| OWN-1207-11 | Undangan tamu dengan QR lewat email | F09-T02,F07-T03 | Migrasi aditif (Guest.email/kode QR, EmailOutbox.guestId, GUEST_INVITATION) disetujui owner untuk VPS dev; undangan otomatis saat tamu ditambah + kirim ulang (ganti email → QR lama tidak berlaku); tamu tetap verifikasi identitas di pintu | DONE |
| OWN-1207-12 | Jadwal acara + countdown: placeholder Sabtu 12 Des 2026 15.00–21.00 WIB (tanggal belum final), dipakai di landing, tiket, Tiket Saya, email; harga Fun Match Rp175.000 sesuai poster | F08-T03,F07 | Admin mengisi tanggal/jam/venue/technical meeting + tanda final; section "Save the date" + countdown; jadwal + catatan "dapat berubah" di tiket & email | DONE (2026-12-07) |
| OWN-1208-1 | Admin: batalkan peserta + hapus permanen terbatas (keputusan owner 2026-12-08) | F08-T02 | Batalkan (semua status kecuali sudah check-in): status CANCELLED, slot kembali, tiket dicabut, attempt pending dibatalkan, email antrean dibatalkan, alasan wajib, audit. Hapus permanen hanya bila belum pernah bayar/tiket/check-in/benefit; hapus bukti & file; alasan wajib; audit tanpa data pribadi | DONE |
| OWN-1208-2 | Laporan: berita acara, keuangan, daftar hadir & rekap peserta, rekap benefit & tamu (halaman cetak/PDF + CSV) | F08-T04 | Halaman /admin/reports (ADMIN/DEVELOPER), angka dari server, CSV aman formula-injection + BOM UTF-8, print stylesheet, audit unduhan | DONE |
| OWN-1208-3 | Email otomatis setelah kirim pendaftaran | F07-T03 | Sudah ada (REGISTRATION_CONFIRMATION diantrekan saat create); verifikasi di production | DONE |
| OWN-1209-1 | Slot hanya terpakai setelah bukti diunggah / lunas (keputusan owner 2026-12-09) | F05-T02 | Pendaftar yang belum unggah bukti tidak memakan kuota; slot terpakai = CONFIRMED + menunggu verifikasi; unggah bukti ditolak bila kuota penuh (dengan lock); counter publik + admin memakai aturan yang sama; tes slot terakhir bersamaan | DONE |
| OWN-1209-2 | Email notifikasi panitia setiap bukti transfer diunggah (keputusan owner 2026-12-09) | F07-T03 | Penerima dari env `ADMIN_NOTIFY_EMAILS` (tidak di Git); 1 email per unggahan (idempotent), lewat outbox; isi tanpa file bukti; link ke menu Pembayaran | DONE |
| OWN-1209-3 | Batalkan (undo) check-in yang salah, peserta dan tamu (keputusan owner 2026-12-09) | F09-T01 | ADMIN/DEVELOPER kapan saja; SCANNER hanya check-in miliknya ≤ 5 menit; alasan wajib; ditolak bila benefit sudah diambil; audit `CHECK_IN_UNDONE` (waktu + petugas asli); tanpa migration; tes peran/batas waktu/benefit/race | DONE |
| OWN-1209-4 | Script reset semua data peserta & tamu sebelum launch (keputusan owner 2026-12-09) | F08-T02 | Pratinjau default tanpa data pribadi; hapus hanya dengan `PURGE_EXECUTE=1` + frasa berisi jumlah; satu transaksi berkunci, batal bila data berubah; audit log disimpan + satu baris `PARTICIPANT_DATA_PURGED`; file bukti dihapus setelah commit; DB dev bersama ditolak; tanpa migration | DONE (kode + tes; dijalankan owner di production) |

## Locked implementation decisions

- Frontend never imports Prisma or server secrets; backend owns all business logic.
- API prefix is `/api/v1` with `{ data, meta? }` success and `{ error: { code, message, requestId, fieldErrors? } }` failure envelopes.
- Manual Payment is the initial mode. Provider is snapshotted on registration/payment attempt.
- Participant access uses a high-entropy token exchange into a scoped HttpOnly session.
- Quota is reserved transactionally per team for Tournament and per person for Fun Match.
- PostgreSQL uses UUID keys, UTC `timestamptz`, integer IDR and SQL migrations for partial indexes/check constraints.
- Payment, registration, ticket, attendance and email statuses remain separate state machines.
- Ticket/payment confirmation is transactional and idempotent; provider/network email calls do not run inside the transaction.
- One QR represents a Tournament team until split-arrival rules are approved.
- Production builds are prepared locally/CI only; this plan does not authorize deployment or VPS changes.

## Definition of done

A task is `DONE` only when implementation exists, acceptance criteria are satisfied, relevant commands and actual outcomes are recorded, public contracts/documentation are updated, and `HANDOFF.md` identifies the next specific task. Missing external facts remain explicit launch gates rather than fabricated configuration.

## Rencana OWN-1208 — hapus peserta, laporan, email konfirmasi (disusun 2026-12-08, belum dikerjakan)

Keputusan owner 2026-12-08: (1) "Batalkan + hapus permanen terbatas"; (2) empat laporan: berita acara, laporan keuangan, daftar hadir & rekap peserta, rekap benefit & tamu; (3) format halaman cetak (PDF lewat print browser) + CSV. Tidak ada migration schema yang diperlukan.

### OWN-1208-1 — Batalkan / hapus peserta (backend + admin)

Aturan bersama (satu fungsi `adminActionsOf`, dipakai tombol panel dan guard API):
- **Batalkan** boleh untuk semua pendaftaran kecuali yang sudah CANCELLED atau sudah check-in.
- **Hapus permanen** hanya bila belum pernah bayar: tidak ada attempt PAID/REFUNDED, tidak ada bukti APPROVED, tidak ada tiket, status bukan CONFIRMED, tidak ada benefit.

Backend (`backend/src/modules/participants/`):
1. Kontrak: `participantCancelRequestSchema` dan `participantDeleteRequestSchema` (`reason` 5–300 karakter). `ParticipantDetailView` ditambah `cancellation {at, by, reason}` (dibaca dari audit log) dan `actions {canCancel, cancelBlockedReason, canDelete, deleteBlockedReason}`.
2. `ParticipantService.cancel` dalam satu transaksi dengan `SELECT ... FOR UPDATE`: status → CANCELLED (slot kembali); attempt terbuka → CANCELLED; bukti PENDING → REJECTED dengan alasan; tiket ISSUED → REVOKED; email QUEUED → CANCELLED; audit `PARTICIPANT_CANCELLED` (status lama, paid, refundToHandle). Attempt PAID tetap PAID supaya laporan keuangan menampilkannya sebagai "refund perlu ditangani" (refund manual oleh panitia).
3. `ParticipantService.remove` dalam satu transaksi: hapus PaymentProof, PaymentAttempt, EmailOutbox, Registration (TeamMember + FollowProof ikut cascade); audit `PARTICIPANT_DELETED` tanpa nama/email/WA (hanya publicRef, kategori, delegasi, status, nominal attempt, jumlah file). File bukti/follow di private storage dihapus setelah commit. `ParticipantService` menerima `storage` (wiring di `server.ts`).
4. Route ADMIN/DEVELOPER, CSRF, no-store: `POST /api/v1/admin/participants/:id/cancel` dan `POST /api/v1/admin/participants/:id/delete` (body `{reason}`); 404 / 409 (`ALREADY_CANCELLED`, `ALREADY_CHECKED_IN`, `HAS_PAYMENT_RECORDS`) / 422.
5. Tes integrasi (DB test lokal): batalkan peserta belum bayar dan sudah bayar (tiket dicabut, slot kembali, QR ditolak scanner, email antrean batal); tolak batal setelah check-in; hapus peserta belum bayar (baris + file hilang, audit tanpa PII); tolak hapus peserta yang sudah bayar; SCANNER 403; alasan kosong 422.

Frontend (`participants-panel.tsx`, `lib/admin-participants.ts`):
6. Di panel detail: tombol "Batalkan pendaftaran" dan "Hapus permanen" (danger, hanya muncul bila `actions` mengizinkan; bila tidak, tampil alasan). Dialog konfirmasi aksesibel dengan alasan wajib; hapus permanen meminta mengetik nomor registrasi. Setelah sukses: refresh daftar + statistik, toast status. Tampilkan blok "Dibatalkan oleh … · alasan" pada peserta CANCELLED.

### OWN-1208-2 — Laporan (halaman cetak + CSV)

DONE 2026-12-09. Implementasi akhir sedikit berbeda dari rencana: satu endpoint JSON `GET /api/v1/admin/reports` dan CSV `GET /api/v1/admin/reports/:kind.csv` dengan `kind` = `participants` | `finance` | `benefits` | `guests`; pemisah `;` (Excel lokal Indonesia). Nomor halaman mengikuti opsi header/footer browser saat cetak.

Backend modul baru `backend/src/modules/reports/` (ADMIN/DEVELOPER, no-store, audit `REPORT_EXPORTED` per unduhan CSV):
1. `GET /api/v1/admin/reports/summary` — JSON untuk keempat laporan (angka dihitung server, hanya acara terbaru).
2. `GET /api/v1/admin/reports/:kind.csv` (`finance`, `attendance`, `benefits`) — UTF-8 dengan BOM agar terbuka rapi di Excel, setiap sel diawali `'` bila dimulai `= + - @` tab/CR (anti formula injection), nama file berisi tanggal.

Isi laporan:
- **Berita acara**: nama acara, tanggal, venue; jumlah pendaftar per kategori dan status; jumlah hadir (peserta + tamu); ringkasan pembayaran terverifikasi; catatan kejadian (input bebas di halaman, tidak disimpan); kolom tanda tangan (Ketua Pelaksana, Bendahara, perwakilan HIPMI PT UNJ — nama diisi manual saat cetak).
- **Laporan keuangan**: pendapatan terverifikasi (attempt PAID) per kategori dan per delegasi, dipisah harga tiket dan biaya admin; menunggu verifikasi; ditolak/kedaluwarsa/dibatalkan; daftar "sudah bayar lalu dibatalkan" (refund perlu ditangani); rincian per transaksi (no. registrasi, nama/tim, kategori, delegasi, metode, nominal, referensi bank, tanggal verifikasi, verifikator).
- **Daftar hadir & rekap peserta**: per kategori; tim + anggota / nama; delegasi & instansi; WA; status bayar; waktu check-in dan petugas; kolom paraf kosong untuk versi cetak.
- **Rekap benefit & tamu**: pengambilan benefit per jenis (peserta dan tamu, waktu, petugas); daftar tamu dengan status undangan dan check-in.

Frontend:
3. Menu baru "Laporan" (`/admin/reports`, ADMIN/DEVELOPER) di `admin-nav.ts`; tab empat laporan; tombol "Cetak / Simpan PDF" (`window.print()`) dan "Unduh CSV".
4. Stylesheet `@media print`: sembunyikan shell admin/tombol, A4, kop "HIPMI BEYOND THE COURT", tabel tidak terpotong di tengah baris, nomor halaman, tanggal cetak. Tanpa library PDF tambahan.
5. Tes: unit CSV escaping + agregasi angka (cocok dengan dashboard), integrasi akses (SCANNER 403, tanpa sesi 401), dan cek visual cetak di desktop.

### OWN-1208-3 — Email konfirmasi setelah pendaftaran

Sudah terimplementasi: `REGISTRATION_CONFIRMATION` diantrekan di outbox saat pendaftaran dibuat dan dikirim oleh outbox worker. Yang tersisa: verifikasi di production dengan satu pendaftaran uji berlabel (TEST) setelah event dipublikasikan, cek status email di detail peserta, lalu batalkan/hapus data uji itu memakai fitur OWN-1208-1. Di lokal, email hanya terkirim ke alamat di `EMAIL_DEV_ALLOWLIST`.

### Urutan dan deploy

OWN-1208-1 → OWN-1208-2 → OWN-1208-3. Setelah selesai: deploy backend dulu, lalu frontend (tanpa migration). Draft awal kode OWN-1208-1 (belum dites) tersimpan sebagai patch di luar repo (scratchpad sesi agen), boleh dipakai ulang atau ditulis ulang.

## Rencana OWN-1209 — kuota berbasis bukti bayar + notifikasi panitia (draft owner 2026-12-09, belum dikerjakan)

Owner masih menyusun draft perubahan; bagian ini dapat bertambah.

### OWN-1209-1 — Slot hanya terpakai oleh peserta yang sudah mengunggah bukti atau lunas

Keputusan owner: "Dihitung saat bukti diunggah". Pendaftar yang baru mengisi formulir tidak mengurangi slot.
1. `slotHoldingWhere` (event-settings.ts) menjadi: status CONFIRMED, atau NEEDS_REVIEW, atau PENDING yang punya attempt `PENDING_VERIFICATION`. Aturan yang sama dipakai counter landing, pendaftaran, dashboard, menu Peserta dan laporan.
2. Pendaftaran baru hanya ditolak bila slot terpakai sudah sama dengan kuota. Pendaftar yang belum bayar tetap mendapat batas waktu bayar (untuk merapikan data), tetapi batas itu tidak lagi menahan slot.
3. Unggah bukti (`uploadProof`): dalam transaksi dengan lock baris kategori, hitung slot terpakai (tidak termasuk pendaftar itu sendiri). Bila penuh, tolak dengan pesan jelas "Slot kategori ini sudah penuh", dan email peserta tidak dikirimi apa pun yang menyesatkan. Unggah ulang setelah ditolak juga melewati cek ini.
4. Bukti ditolak / persetujuan dibatalkan / pendaftaran dibatalkan langsung mengembalikan slot.
5. Halaman pembayaran menampilkan sisa slot terkini dan peringatan "pastikan slot masih tersedia sebelum transfer", agar peserta tidak transfer saat slot habis. Risiko tersisa (peserta sudah transfer lalu slot habis sebelum ia mengunggah) ditangani refund manual panitia; dicatat di laporan keuangan.
6. Tes: pendaftar belum bayar tidak memakan slot; slot terakhir diperebutkan dua unggahan bersamaan → hanya satu diterima; tolak bukti mengembalikan slot; counter publik konsisten.
Tanpa migration.

### OWN-1209-2 — Email notifikasi ke panitia saat bukti transfer masuk

Keputusan owner: kirim saat bukti diunggah (termasuk unggah ulang); penerima disimpan di env backend.
1. Env baru `ADMIN_NOTIFY_EMAILS` (daftar dipisah koma, divalidasi) di `backend/.env`, `.env.example` (placeholder) dan env EasyPanel `backend`. Dua alamat dari owner; tidak ditulis di Git/dokumentasi.
2. Enum `EmailKind` ditambah `ADMIN_PAYMENT_NOTIFICATION` → **migration** (hanya `ALTER TYPE ... ADD VALUE`). Migration DB dev VPS perlu izin owner; production dijalankan owner (`db:deploy`).
3. Saat bukti tersimpan, dalam transaksi yang sama dibuat satu baris outbox `admin-proof:<proofId>` (idempotent). Worker merender email ke semua alamat `ADMIN_NOTIFY_EMAILS`: subjek "Bukti transfer masuk — REG-…", isi no. registrasi, kategori, delegasi, nominal, versi bukti (unggahan ke-n), waktu, tombol ke `/admin/payments`. Tanpa lampiran bukti, tanpa WA. Bila env kosong, baris dilewati dengan alasan jelas.
4. Di lokal tetap mengikuti `EMAIL_DEV_ALLOWLIST`.
5. Tes: satu unggahan = satu notifikasi (juga saat worker berjalan bersamaan); unggah ulang = notifikasi baru; env kosong → dilewati; isi email tidak memuat file bukti.

### OWN-1209-3 — Batalkan (undo) check-in

Keputusan owner 2026-12-09: admin + scanner 5 menit; berlaku untuk peserta dan tamu; tolak bila benefit sudah diambil.
1. `POST /api/v1/admin/check-in/undo` body `{ code, reason }` (`code` = QR atau no. registrasi / kode undangan; `reason` 3–300). ADMIN/DEVELOPER/SCANNER, CSRF, no-store.
2. Dalam satu transaksi dengan lock baris Ticket/Guest: hapus baris `Attendance`/`GuestAttendance`. 409 `NOT_CHECKED_IN`, 409 `BENEFIT_TAKEN` (ada `BenefitRedemption`), 403 `UNDO_NOT_ALLOWED` (SCANNER bukan pencatat atau lewat 5 menit), 404 `NOT_FOUND`. Audit `CHECK_IN_UNDONE` berisi waktu + petugas asli dan alasan.
3. UI: scanner (tombol "Batalkan check-in" di kartu "Masuk" dan kartu "Sudah check-in" bila diizinkan), panel Peserta (Tindakan admin) dan Guest list (baris tamu hadir). Setelah dibatalkan, peserta/tamu bisa di-scan ulang.
4. Tanpa migration. Tes: admin undo → scan ulang READY; scanner milik sendiri ≤ 5 menit OK, milik orang lain / > 5 menit 403; benefit → 409; belum check-in → 409; batal peserta setelah undo diizinkan.

### OWN-1209-4 — Reset data peserta & tamu sebelum launch (script CLI)

Keputusan owner 2026-12-09:
- Hapus **semua** pendaftaran (termasuk yang lunas) dan **semua** tamu.
- **Simpan** audit log.
- Dijalankan owner dari Console backend setelah backup. Agent tidak mengakses DB production.

Rincian:
1. `npm run purge:participants -w backend` (`backend/prisma/purge-participants.ts`; logika di `src/infrastructure/participant-purge.ts`).
   - **Pratinjau secara default:** jumlah per tabel plus daftar no. registrasi/kategori/status, tanpa nama/email/WA.
   - **Menghapus** hanya dengan `PURGE_EXECUTE=1` plus frasa `HAPUS <n> PESERTA <m> TAMU`.
2. **Target:** production (`HIPMI_ALLOW_PRODUCTION_DB=1`) atau DB lokal disposable. DB dev VPS bersama ditolak.
3. **Satu transaksi:**
   - lock tabel Registration/PaymentAttempt/PaymentProof/Guest;
   - hitung ulang; batal bila data berubah sejak pratinjau;
   - hapus anak → induk;
   - pastikan semua nol;
   - tulis audit `PARTICIPANT_DATA_PURGED` (hanya jumlah).
   File bukti (`proofs/`, `follows/`) dihapus setelah commit. QRIS, admin, acara, kategori, pengaturan pembayaran, dan audit log tidak disentuh.
4. **Tes:** semua data peserta/tamu terhapus, konfigurasi + audit tetap, pratinjau tanpa data pribadi, data berubah → ditolak tanpa menghapus.

### Urutan yang disarankan
OWN-1208-1 (batalkan/hapus) → OWN-1209-1 (kuota) → OWN-1209-2 (notifikasi) → OWN-1208-2 (laporan, memakai aturan kuota baru). Deploy: backend (+ migration OWN-1209-2 oleh owner) lalu frontend.
