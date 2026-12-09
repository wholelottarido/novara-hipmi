# API Documentation

**Base path:** `/api/v1`  
**Status:** Foundation only; entries below distinguish implemented and planned endpoints.

## Response envelope

```json
{ "data": {}, "meta": {} }
```

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Pesan aman untuk pengguna.",
    "requestId": "uuid",
    "fieldErrors": {}
  }
}
```

## Implemented

### `GET /health`

- Access: public.
- Cache: `no-store`.
- Success: `200 { "data": { "status": "ok" } }`.
- Does not expose database, environment, build, or credential details.

### Admin authentication (`/admin/auth`)

Aktif hanya bila backend memiliki `DATABASE_URL` dan `SESSION_SECRET` (wajib di production). Diuji dengan repository in-memory; verifikasi terhadap PostgreSQL nyata masih tertunda (F02-T01 BLOCKED).

| Method & path | Access | Behavior |
|---|---|---|
| `POST /admin/auth/login` | Public, rate limited | Body `{ email, password }` (Zod `adminLoginRequestSchema`). `200 { data: { admin: { id, email, role }, csrfToken, expiresAt } }` + cookie sesi. `401 INVALID_CREDENTIALS` generik untuk akun tidak ada/nonaktif/password salah. `429 RATE_LIMITED` + `Retry-After` setelah 5 kegagalan per email+IP atau 30 per IP dalam 15 menit. |
| `GET /admin/auth/session` | Admin session | `200` bentuk sama dengan login (memulihkan `csrfToken` setelah reload). `401 UNAUTHENTICATED`. |
| `POST /admin/auth/logout` | Admin session + `x-csrf-token` | `204`, sesi dicabut di DB, cookie dihapus. `403 CSRF_INVALID` tanpa token valid. |

- Cookie: `hipmi_admin` (dev) / `__Host-hipmi_admin` (production), `HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` di production. Token acak 256-bit; DB hanya menyimpan SHA-256 hash.
- Semua respons auth `Cache-Control: no-store`.
- Audit: `ADMIN_LOGIN_SUCCEEDED`, `ADMIN_LOGIN_FAILED`, `ADMIN_LOGIN_RATE_LIMITED`, `ADMIN_LOGOUT`, `AUTHZ_DENIED`. Email dan password tidak dicatat; IP disimpan sebagai HMAC.
- Middleware `requireAdmin(...roles)`: `401 UNAUTHENTICATED`, `403 FORBIDDEN` (role salah, diaudit), `403 CSRF_INVALID` untuk metode unsafe tanpa `x-csrf-token` valid.
- Provisioning akun hanya via CLI lokal `npm run admin:create -w backend` (tidak ada signup admin publik).
- **Role per sesi (2026-12-06):** `AdminSession.role` menyimpan role efektif. Akun `DEVELOPER` yang login dengan password biasa mendapat sesi `ADMIN`; hanya password developer terpisah (`DeveloperCredential`) yang membuka sesi `DEVELOPER`. Respons login/session mengembalikan role sesi; audit `ADMIN_LOGIN_SUCCEEDED` menyimpan `{ sessionRole, accountRole }`.

### `GET /admin/settings/payment`

- Access: sesi **DEVELOPER** saja (`requireAdmin("DEVELOPER")`). Anonim `401 UNAUTHENTICATED`; sesi ADMIN/SCANNER `403 FORBIDDEN` + audit `AUTHZ_DENIED` (termasuk panggilan API langsung).
- Cache: `no-store`.
- Success `200 { data: { event: { slug, title, status }, activeMode: "MANUAL"|"MIDTRANS", midtransReady, version, updatedAt, updatedBy, pendingByProvider: { MANUAL, MIDTRANS }, changeAvailable: false } }`; event terbaru; pending = attempt berstatus PENDING_PAYMENT/PENDING_VERIFICATION/NEEDS_REVIEW.
- `404 PAYMENT_SETTINGS_NOT_CONFIGURED` bila belum ada event/pengaturan.
- `changeAvailable: true` bila endpoint PATCH aktif.

### `PATCH /admin/settings/payment` (F10-T02)

- Access: sesi **DEVELOPER** + `x-csrf-token` + Origin frontend + header `x-step-up-token` (grant dari `/reauth`).
- Body (`paymentModeChangeRequestSchema`): `{ activeMode: "MANUAL"|"MIDTRANS", expectedVersion: number, reason: string 10–500 }`. Invalid → `422`.
- Satu transaksi: konsumsi grant → cek event/settings → cek `version` → cek kesiapan → `UPDATE ... WHERE version = expectedVersion` (version +1, `updatedById`) → audit `PAYMENT_MODE_CHANGED` (`oldValues`/`newValues` `{ activeMode, version }`, `reason`). Gagal di langkah mana pun → semua di-rollback, termasuk konsumsi grant (grant dapat dipakai ulang sampai kedaluwarsa).
- Success `200 { data: { activeMode, previousMode, version } }`, `no-store`.
- Errors (semua diaudit `PAYMENT_MODE_CHANGE_REJECTED` dengan `reason` = kode, tanpa token): `403 STEP_UP_REQUIRED` (grant hilang/salah/kedaluwarsa/dipakai/akun atau IP lain), `409 VERSION_CONFLICT`, `409 MODE_UNCHANGED`, `409 MIDTRANS_NOT_READY` (`midtransReady=false`), `404 PAYMENT_SETTINGS_NOT_CONFIGURED`.
- Hanya `PaymentSettings` yang berubah; `Registration.modeSnapshot` dan `PaymentAttempt.provider` yang sudah ada tidak disentuh (diuji integrasi). Pendaftaran baru (F05-T03) wajib membaca mode aktif saat reservasi dan menyimpannya sebagai snapshot.

### `POST /admin/settings/payment/reauth` (F10-T01)

- Access: sesi **DEVELOPER** + header `x-csrf-token` + Origin frontend. Anonim `401`; sesi ADMIN (termasuk akun DEVELOPER yang login dengan password biasa) `403 FORBIDDEN` + audit `AUTHZ_DENIED`; tanpa CSRF `403 CSRF_INVALID`.
- Body: `{ "password": string }` (password developer; contract `stepUpRequestSchema`). Kosong/invalid → `422 VALIDATION_ERROR`.
- Success `200 { data: { grantToken, scope: "payment-mode:change", expiresAt } }`, `Cache-Control: no-store`. Grant berlaku 5 menit, sekali pakai, terikat ke akun + hash IP + scope; menerbitkan grant baru menghanguskan grant lama yang belum dipakai. Hanya SHA-256 token yang disimpan (`StepUpGrant.tokenHash`).
- Password salah → `401 REAUTH_INVALID` + audit `STEP_UP_FAILED`. Rate limit: 5 kegagalan/akun dan 20/IP per 15 menit → `429 RATE_LIMITED` + `Retry-After` + audit `STEP_UP_RATE_LIMITED`. Sukses → audit `STEP_UP_GRANTED` (`{ scope, expiresAt }`, tanpa password/token).
- Pemakaian grant (F10-T02): klien mengirim `grantToken` bersama permintaan perubahan; server memanggil `StepUpService.consume` (UPDATE bersyarat atomik). Grant hilang/salah/kedaluwarsa/sudah dipakai/akun atau IP lain → `403 STEP_UP_REQUIRED`.

### Pendaftaran publik (F05-T02/T03) — `POST /registrations`

Publik tanpa akun, Origin wajib frontend, `no-store`, rate limit 10 kiriman/IP/15 menit (`429` + `Retry-After`).

- Body `registrationCreateRequestSchema` (discriminated by `categoryType`):
  - `TOURNAMENT`: `teamName` 2–60, `contactName` (perwakilan) 2–100, `members` string[] (server mewajibkan tepat `Category.teamSize`).
  - `FUN_MATCH`: `contactName` 2–100.
  - Bersama: `email` (dinormalisasi huruf kecil), `delegationType` `HIPMI_PT|EXTERNAL`, `institution` 2–120, `consent: true`, `idempotencyKey` (UUID per formulir).
  - Field lain (mis. harga) diabaikan.
- Server (satu transaksi): acara terbaru + kategori sesuai tipe → `SELECT … FOR UPDATE` pada baris kategori → hitung slot terisi (definisi sama dengan `/public/event`) → cek status/periode/kuota/harga → mode pembayaran aktif harus `MANUAL` (Midtrans belum ada → `503 PAYMENT_METHOD_UNAVAILABLE`) → buat `Registration` PENDING (snapshot harga & mode, `reservationExpiresAt = now + REGISTRATION_HOLD_HOURS`), `TeamMember`, `PaymentAttempt` PENDING_PAYMENT.
- Sukses `201 { data: RegistrationCreatedView }` = `{ publicRef "REG-XXXXXXXX", accessToken, status, category, amountIdr, ticketPriceIdr, adminFeeIdr, paymentMode, reservationExpiresAt }` (`amountIdr` = total = harga tiket + biaya admin acara saat itu; dihitung server, field harga dari klien diabaikan) + cookie `hipmi_reg` (`__Host-` di production; HttpOnly, SameSite=Strict, `PARTICIPANT_SESSION_DAYS`). Audit `REGISTRATION_CREATED` (tanpa PII).
- Kirim ulang dengan `idempotencyKey` sama → `200` registrasi & token yang sama (token = HMAC server dari key; hanya SHA-256 token disimpan). Key sama dengan data lain → `409 IDEMPOTENCY_MISMATCH`.
- Error: `409 CATEGORY_FULL`, `409 REGISTRATION_CLOSED` (draft/ditutup/di luar periode/harga belum diisi), `422 VALIDATION_ERROR` (termasuk jumlah pemain ≠ teamSize → `fieldErrors.members`).

### Akses status privat (F05-T04)

- Tautan pribadi: `/tiket#akses=<token>` (token di fragment URL: tidak terkirim ke server/log; halaman menghapusnya dari address bar segera).
- `POST /registrations/access { token }` → `200 { data: RegistrationStatusView }` + cookie peserta; token salah → `401 ACCESS_INVALID` (rate limit 20 gagal/IP/15 menit).
- `GET /registrations/me` (cookie) → `200 { data: RegistrationStatusView }` = `{ publicRef, status (PENDING melewati reservasi tampil EXPIRED), event, category, teamName, contactName, members, email, delegationType, institution, amountIdr, ticketPriceIdr, adminFeeIdr, paymentMode, payment: { status, expiresAt }, reservationExpiresAt, createdAt }`; tanpa/akses salah → `401 NO_ACCESS`.
- `DELETE /registrations/me` → `204`, hapus cookie di perangkat ini.

### Pembayaran manual (F06)

**Rekening resmi (F06-T01)** — `PUT /admin/settings/payment/bank` (DEVELOPER + CSRF + header `x-step-up-token` dari `/reauth` dengan `{ scope: "payment-bank:change" }`). Body `manualBankUpdateRequestSchema`: `bankName` 2–60, `accountNumber` angka (boleh spasi/minus) 6–30, `accountHolder` 2–100, `notes` ≤300, `expectedVersion`. Satu transaksi: konsumsi grant → cek versi → simpan `PaymentSettings.manualBankConfig` (versi +1) → audit `PAYMENT_BANK_CHANGED` (old/new rekening). Error: `403 STEP_UP_REQUIRED`, `409 VERSION_CONFLICT`, `422`; ditolak diaudit `PAYMENT_BANK_CHANGE_REJECTED`. `GET /admin/settings/payment` kini menyertakan `manualBank` (null bila belum valid). `POST /reauth` menerima `scope` (`payment-mode:change` default | `payment-bank:change`); grant satu scope tidak berlaku untuk scope lain. Publikasi acara bermode MANUAL tanpa rekening valid → `409 PAYMENT_NOT_CONFIGURED`.

**Status peserta** — `RegistrationStatusView` bertambah `paymentInstructions` (rekening resmi, hanya saat MANUAL + PENDING + belum kedaluwarsa + rekening valid; tidak pernah rekening karangan), `latestProof { version, status, uploadedAt, originalName, rejectionReason }`, `canUploadProof`.

**Unggah bukti (F06-T02)** — `POST /registrations/me/payment-proof` (cookie peserta, Origin frontend). Body = isi file mentah, `Content-Type` `image/png|image/jpeg|application/pdf`, header `x-file-name` (URL-encoded). Maks 5 MB (`413 PAYLOAD_TOO_LARGE`); magic bytes harus cocok dengan Content-Type (`422 PROOF_TYPE_INVALID`); rate limit 10/IP/15 menit. Disimpan di `PRIVATE_UPLOAD_DIR` (nama acak, SHA-256), `PaymentProof` versi baru (PENDING lama → SUPERSEDED), attempt → `PENDING_VERIFICATION`, slot ditahan selama verifikasi. Error `409`: `ALREADY_PAID`, `RESERVATION_EXPIRED`, `PAYMENT_NOT_CONFIGURED`, `PROOF_NOT_ALLOWED`; `401 NO_ACCESS`. Sukses `201 { data: RegistrationStatusView }` + audit `PAYMENT_PROOF_UPLOADED`. Unggahan tidak pernah menandai lunas.

**Verifikasi admin (F06-T03/T04)** — `/admin/payments`, ADMIN & DEVELOPER (SCANNER 403), `no-store`, perubahan butuh CSRF.
- `GET /admin/payments?status=PENDING_VERIFICATION|PAID|REJECTED|all&q=&offset=&limit=` → `{ items: PaymentQueueItem[], matched, counts }` (hanya MANUAL, acara terbaru; antrean menunggu urut terlama dulu).
- `GET /admin/payments/proofs/:proofId/file` → file asli (Content-Type tersimpan, `nosniff`, CSP `sandbox`, `no-store`); audit `PAYMENT_PROOF_VIEWED`.
- `POST /admin/payments/:attemptId/approve { proofId, bankReference? }` → attempt `PAID`, bukti `APPROVED`, registrasi `CONFIRMED`, outbox `PAYMENT_APPROVED` (QUEUED), audit `PAYMENT_APPROVED`.
- `POST /admin/payments/:attemptId/reject { proofId, reason 5–300 }` → attempt `REJECTED`, bukti `REJECTED` + alasan (terlihat peserta), hold slot diulang `REGISTRATION_HOLD_HOURS`, outbox `PAYMENT_REJECTED`, audit `PAYMENT_REJECTED`; peserta boleh unggah ulang.
- Keputusan mengunci baris attempt (`FOR UPDATE`): `409 ALREADY_DECIDED` (sudah diputuskan/admin lain lebih dulu), `409 PROOF_OUTDATED` (bukan bukti terbaru), `409 REGISTRATION_NOT_PENDING`, `409 BANK_REFERENCE_USED` (referensi mutasi unik), `404 PAYMENT_NOT_FOUND`.
- `POST /admin/payments/:attemptId/revoke { reason 5–300 }` (OWN-1207-7) — batalkan persetujuan yang keliru: hanya status `PAID` (`409 NOT_APPROVED`); ditolak bila peserta sudah check-in (`409 ALREADY_CHECKED_IN`). Attempt → `REJECTED` (`confirmedAt` null), bukti APPROVED → `REJECTED` dengan alasan "Persetujuan dibatalkan: …" dan referensi mutasi dilepas, registrasi → `PENDING` + hold baru, tiket ISSUED → `REVOKED` (bila ada), outbox `PAYMENT_REJECTED`, audit `PAYMENT_APPROVAL_REVOKED` (old/new). Tidak ada data yang dihapus. Peserta bisa unggah bukti baru.
- Belum: tiket QR setelah persetujuan (F07-T01/T02) dan pengiriman email (outbox hanya diantrikan).

**QRIS statis panitia (OWN-1207-8)** — saluran manual kedua di samping transfer bank; disimpan di `PaymentSettings.manualBankConfig.qris` (`storageKey`, `mimeType`, `merchantName`, `updatedAt`), file di `PRIVATE_UPLOAD_DIR/qris/`. Simpan rekening tidak menghapus QRIS dan sebaliknya.
- `PUT /admin/settings/payment/qris` — DEVELOPER + CSRF + `x-step-up-token` (scope `payment-bank:change`) + `x-expected-version` + `x-qris-merchant` (URL-encoded, 2–80); body = gambar PNG/JPEG mentah ≤2 MB (magic bytes wajib cocok; `422 QRIS_TYPE_INVALID`, `413`). Gambar lama dihapus setelah commit. Audit `PAYMENT_QRIS_CHANGED`.
- `DELETE /admin/settings/payment/qris` — header sama tanpa merchant; `409 QRIS_NOT_SET` bila belum ada. Audit `PAYMENT_QRIS_REMOVED`. Penolakan diaudit `PAYMENT_QRIS_CHANGE_REJECTED`.
- `GET /admin/settings/payment/qris` — DEVELOPER, pratinjau gambar (`no-store`, `nosniff`). `GET /admin/settings/payment` menyertakan `manualQris { merchantName, updatedAt } | null`.
- Peserta: `RegistrationStatusView.qris { merchantName, version } | null`; gambar via `GET /registrations/me/qris` (cookie peserta, hanya saat masih menunggu pembayaran manual; selain itu `404 QRIS_NOT_AVAILABLE`). `canUploadProof` = (rekening atau QRIS) + attempt boleh unggah. Publikasi acara MANUAL butuh rekening **atau** QRIS.

### WhatsApp peserta, syarat follow Instagram & grup WA (2026-12-08) — migrasi `20261208030000_whatsapp_follow_proof`

- Harga tiket ditentukan server dari `delegationType`: `HIPMI_PT` (label "Anggota HIPMI PT UNJ") memakai `memberPriceIdr` bila diisi, selain itu `priceIdr`; disnapshot di `priceSnapshotIdr`.
- `POST /registrations` wajib `whatsapp` (08…, +62…, 62…; spasi/tanda minus boleh). Server menormalkan ke `628…` (10–15 digit) dan menyimpan di `Registration.whatsapp` (nullable untuk data lama). Tampil di view status, antrean pembayaran (`registration.whatsapp`) dan peserta (`whatsapp`).
- `POST /registrations/me/follow-proof/:account` (cookie peserta; `account` = `HIPMI_PT_UNJ` | `SKITRAW`, akun di `FOLLOW_ACCOUNTS` contracts) — body raw `image/png`/`image/jpeg` ≤5 MB (magic bytes dicek; PDF ditolak `422 PROOF_TYPE_INVALID`). Satu file per akun; unggah ulang mengganti file lama. Hanya selama pendaftaran `PENDING` dan belum kedaluwarsa. Rate limit unggah bersama bukti bayar: 30/15 menit/IP. Audit `FOLLOW_PROOF_UPLOADED`. Respons `201 { data: RegistrationStatusView }`.
- `POST /registrations/me/payment-proof` sekarang `409 FOLLOW_PROOF_REQUIRED` sampai kedua screenshot follow ada; `canUploadProof` ikut memperhitungkannya.
- View status menambah `whatsapp`, `followProofs` (`{ HIPMI_PT_UNJ: uploadedAt|null, SKITRAW: … }`), `canUploadFollowProof`, `whatsappGroupUrl` (hanya bila `CONFIRMED` + tiket `ISSUED` dan link kategori diisi).
- Admin: `PaymentQueueItem.followProofs[]` dan `ParticipantDetailView.followProofs[]` (`id, account, uploadedAt`); file via `GET /admin/payments/follow-proofs/:id/file` (peran review pembayaran; header sama dengan bukti bayar; audit `FOLLOW_PROOF_VIEWED`).
- `PATCH /admin/event-settings/extras` menerima `whatsappGroups { TOURNAMENT, FUN_MATCH }` (link `https://chat.whatsapp.com/…` atau string kosong), disimpan di `Event.publishedContent.whatsappGroups`; hanya di view admin, tidak pernah di view publik. Email tiket memuat link grup kategori bila ada; email konfirmasi memuat syarat follow.

### Undangan tamu dengan QR (OWN-1207-11) — migrasi `20261207060000_guest_invitation`

- Skema (aditif): `Guest.email?`, `Guest.inviteTokenHash?` (UNIQUE), `Guest.encryptedInviteToken?`; `EmailOutbox.registrationId` kini opsional + `EmailOutbox.guestId?` (FK Guest, ON DELETE CASCADE) + CHECK tepat satu penerima; enum `EmailKind.GUEST_INVITATION`.
- `POST /admin/guests` menerima `email` opsional → token acak (`HPG1.<token>` di QR; DB menyimpan SHA-256 + AES-256-GCM) dan email `GUEST_INVITATION` diantrikan dalam transaksi yang sama.
- `POST /admin/guests/:id/invite { email? }` — ADMIN/DEVELOPER + CSRF. `202 { data: { guest, queued: true } }` saat diantrikan; `200 { queued: false }` bila undangan sebelumnya masih menunggu (tidak dobel). Email berbeda → email diperbarui, antrean lama dibatalkan, **QR baru** (lama tidak berlaku). Tanpa email → `422`; sudah hadir → `409 GUEST_CHECKED_IN`; audit `GUEST_INVITATION_QUEUED { qrRotated }` (tanpa alamat).
- `GuestView` + `email`, `invite { status, at, lastError, previewOnly }` (`previewOnly` = di development alamat di luar `EMAIL_DEV_ALLOWLIST` hanya dibuat pratinjau).
- Email "KAMU DIUNDANG." (desain situs) berisi kode undangan + QR (`cid:guest-qr`); tamu tetap wajib verifikasi identitas di pintu. Scanner (F09-T01) nanti mencocokkan `HPG1.` ke `Guest.inviteTokenHash`.

### Hapus tamu — `DELETE /admin/guests/:id`

ADMIN & DEVELOPER + CSRF. Menghapus tamu beserta check-in-nya dalam satu transaksi (keputusan owner OWN-1207-6). `200 { data: { id } }` + audit `GUEST_DELETED` (kode undangan + waktu/petugas check-in yang terhapus, tanpa nama); punya catatan lain (mis. benefit) → `409 GUEST_HAS_RECORDS`; tidak ada → `404 GUEST_NOT_FOUND`.

### Tiket QR (F07-T01/T02) & akses dengan nomor pendaftaran (OWN-1207-10)

- **Penerbitan:** di dalam transaksi `approve` (`modules/tickets/tickets.ts::issueTicketIn`). Satu tiket per registrasi (UNIQUE), idempoten bila sudah ISSUED; tiket REVOKED (setelah pembatalan) diterbitkan ulang dengan **token baru** (QR lama tidak berlaku). Outbox `TICKET_DELIVERY` diantrikan. Audit `PAYMENT_APPROVED` mencatat `ticketId`/`ticketReissued`.
- **Isi QR:** `HPT1.<token 43 karakter base64url>` — token acak 256-bit tanpa data pribadi. DB menyimpan `tokenHash` (SHA-256, untuk scanner) + `encryptedToken` (AES-256-GCM, kunci `TICKET_ENCRYPTION_KEY`; development tanpa kunci valid memakai kunci turunan HKDF dari `SESSION_SECRET`, production menolak start).
- `GET /registrations/me/ticket` (cookie peserta, `no-store`) → `200 { data: { payload, publicRef, issuedAt, holder, members, category, event } }` hanya bila registrasi CONFIRMED + tiket ISSUED; selain itu `404 TICKET_NOT_AVAILABLE`. `RegistrationStatusView.ticket { status, issuedAt } | null`.
- `POST /registrations/lookup { publicRef, email }` — "Tiket saya" tanpa tautan. `publicRef` boleh huruf kecil/tanpa awalan `REG-` (dinormalisasi `REG-XXXXXXXX`); email case-insensitive, dibandingkan constant-time. Cocok → cookie peserta + `200 { data: RegistrationStatusView }`; tidak cocok → `401 LOOKUP_FAILED` (pesan generik, audit `REGISTRATION_LOOKUP_FAILED` tanpa PII). Rate limit: 10 gagal/IP/15 menit dan 5 gagal/nomor/jam → `429`. Nomor saja tidak cukup (spesifikasi: akses privat tidak boleh hanya dengan ID).
- Tautan `/tiket#akses=…` tetap didukung (untuk email nanti) tetapi tidak lagi ditampilkan di UI.

### Email outbox (F07-T03)

Tidak ada endpoint HTTP. Baris `EmailOutbox` dibuat di transaksi bisnis: `REGISTRATION_CONFIRMATION` (pendaftaran), `PAYMENT_REJECTED` (tolak/batalkan persetujuan), `TICKET_DELIVERY` (tiket terbit; sekaligus pemberitahuan pembayaran diterima — tidak ada email "approved" terpisah). Worker di proses backend (`modules/email/outbox-worker.ts`, tiap `EMAIL_WORKER_INTERVAL_SECONDS`) mengklaim baris QUEUED secara atomik (QUEUED→PROCESSING), merender dari state DB terkini (email yang sudah tidak benar → `CANCELLED` "Dilewati: …"), mengirim, lalu `SENT`; gagal → coba ulang 1/5/15/60/180 menit, `FAILED` setelah 6 percobaan; baris PROCESSING >10 menit dikembalikan ke antrean; `lastError` tanpa alamat email. Kegagalan email tidak membatalkan pembayaran/tiket.
- Transport: `EMAIL_PROVIDER=dev_outbox` → file HTML pratinjau di `PRIVATE_UPLOAD_DIR/outbox-preview/` (tidak terkirim; ditolak di production). `smtp` → SMTP (`SMTP_HOST/PORT/SECURE/USER/PASS`, `EMAIL_FROM`); di luar production hanya alamat di `EMAIL_DEV_ALLOWLIST` yang benar-benar dikirimi, lainnya pratinjau; SMTP belum lengkap di development → pratinjau + peringatan.
- Isi: desain Option B (header wordmark, hero biru + judul kapital, CTA lime, footer ink); tiket memuat QR sebagai lampiran inline (`cid:ticket-qr`); tautan "Tiket saya" berisi token privat; semua nilai peserta di-escape.
- Belum: kirim ulang tiket dari admin (`TICKET_RESEND`, menu Tiket).

### Pengaturan acara & kategori (F08-T03) — `/admin/event-settings`

ADMIN dan DEVELOPER saja (SCANNER/anonim → 403/401), `no-store`, perubahan butuh CSRF. Acara = event terbaru.

- `GET /admin/event-settings` → `200 { data: { event: { id, slug, title, status: DRAFT|PUBLISHED|CLOSED, updatedAt }, categories: AdminCategoryView[] } }`. `AdminCategoryView = { id, type, title, description, priceIdr, quota, teamSize, active, benefits: [{ label, quantity }], updatedAt, state, used, remaining }`.
- `PATCH /admin/event-settings/categories/:id` — body `categoryUpdateRequestSchema`: `title` 3–60, `description` ≤280, `priceIdr` bilangan bulat 0–100.000.000 (harga eksternal/umum, tampil publik), `memberPriceIdr` 1–100.000.000 atau null (harga anggota HIPMI PT UNJ, migrasi `20261208040000_member_price`; null = sama dengan `priceIdr`; hanya di view admin, tidak pernah di view publik), `quota` 0–10.000, `teamSize` 2–10 atau null (hanya Tournament), `active` (buka/tutup manual), `expectedUpdatedAt` (benefit tidak lagi diatur per kategori; lihat `/extras`). Error: `409 VERSION_CONFLICT` (data sudah diubah admin lain), `409 QUOTA_BELOW_USED` (+fieldErrors.quota), `409 CATEGORY_INCOMPLETE` (acara sudah dipublikasikan, kategori dibuka tanpa harga/kuota), `404 CATEGORY_NOT_FOUND`, `422`. Audit `CATEGORY_UPDATED` (old/new). Registrasi lama tetap memakai snapshot harga.
- `PATCH /admin/event-settings/schedule` (OWN-1207-12) — body `eventScheduleUpdateRequestSchema`: `title` 3–80 (nama acara = `Event.title`, dipakai tiket/email/halaman daftar), `startsAt`, `endsAt`, `technicalMeetingAt` (ISO dengan offset, mis. `2026-12-12T15:00:00+07:00`, atau null), `venue` ≤120 (kosong = TBA), `confirmed` (false = tanggal sementara/dapat berubah), `expectedUpdatedAt` = `event.updatedAt`. `endsAt` wajib setelah `startsAt`; `endsAt`/`confirmed` butuh `startsAt`. Disimpan di `Event.eventDate`/`venue`/`technicalMeetingAt` + `publishedContent.schedule {endsAt, confirmed}` (tanpa migrasi). Audit `EVENT_SCHEDULE_UPDATED`. View: `event.schedule` (`EventScheduleView`) di admin, publik (juga saat DRAFT: `{published:false, schedule}`), `RegistrationStatusView.event.schedule`, `RegistrationTicketView.event.schedule`. Email konfirmasi & tiket QR memuat Jadwal acara, Venue dan Technical meeting; undangan tamu memuat Jadwal acara + Venue (+ catatan "dapat berubah").
- `PATCH /admin/event-settings/extras` (OWN-1207-2) — body `eventExtrasUpdateRequestSchema`: `benefits` ≤10 (`label` 2–80, `quantity` 1–100) **berlaku untuk semua kategori**, `tournamentPrize` ≤120 karakter (kosong = tidak ditampilkan; hanya Mini Tournament), `adminFeeIdr` bilangan bulat 0–1.000.000 (biaya admin per pendaftaran; default 0), `expectedUpdatedAt` = `event.updatedAt`. Disimpan di `Event.publishedContent` (`benefits`, `tournamentPrize`; kunci lain dipertahankan) dan disinkronkan ke `CategoryBenefit` setiap kategori dalam satu transaksi (benefit dihapus = dinonaktifkan). Respons = view pengaturan lengkap. Error `409 VERSION_CONFLICT`, `404 EVENT_NOT_CONFIGURED`, `422`. Audit `EVENT_EXTRAS_UPDATED` (old/new). View admin: `event.benefits`, `event.tournamentPrize`, `event.adminFeeIdr` (juga di view publik `event.adminFeeIdr` saat dipublikasikan). Biaya admin disnapshot per pendaftaran: `Registration.priceSnapshotIdr` = harga tiket, `PaymentAttempt.amountIdr` = total; selisihnya = biaya admin (tanpa migration). Mengubah biaya tidak mengubah pendaftaran lama; tiap kategori: `benefits` (daftar bersama) + `prize` (string hanya untuk TOURNAMENT, selain itu null). View publik kategori juga memuat `prize`.
- `PATCH /admin/event-settings/event` — body `{ status, expectedUpdatedAt }`. Publikasi butuh minimal satu kategori dibuka dan semua kategori dibuka punya harga & kuota > 0 (`409 NOTHING_TO_PUBLISH` / `CATEGORY_INCOMPLETE`); `409 STATUS_UNCHANGED`, `409 VERSION_CONFLICT`. Audit `EVENT_STATUS_CHANGED`. Respons = view lengkap terbaru.
- Status pendaftaran per kategori dihitung server: DRAFT atau sebelum `registrationOpenAt` → `upcoming`; setelah `registrationCloseAt` → `closed`; CLOSED atau kategori nonaktif → `closed`; terisi ≥ kuota → `full` (otomatis); selain itu `open`. "Terisi" = registrasi CONFIRMED, NEEDS_REVIEW, dan PENDING yang reservasinya belum kedaluwarsa.

### `GET /public/event` (F05-T01)

Publik, tanpa sesi, `Cache-Control: public, max-age=15`. Acara DRAFT/belum ada → `{ data: { published: false } }` (tanpa harga/kuota). Dipublikasikan/ditutup → `{ data: { published: true, event: { slug, title, status }, categories: [{ type, title, description, priceIdr, quota, teamSize, benefits, state, used, remaining }] } }` (tanpa id internal). Landing (`frontend/src/lib/public-event.ts`) membacanya di server tanpa cache Next (`no-store`, timeout 3 s); gagal/preview → TBA.

### Guest list (F09-T02) — `/admin/guests`

Semua respons `Cache-Control: no-store` (data pribadi). Acara = event terbaru (MVP satu acara); tanpa event → `404 EVENT_NOT_CONFIGURED`.

- `GET /admin/guests?q=&status=all|pending|checked-in&offset=0&limit=50` — ADMIN, DEVELOPER, SCANNER. `200 { data: { event, items: GuestView[], matched, totals: { all, checkedIn } } }`. Cari di nama, kode undangan, delegasi (case-insensitive). `GuestView = { id, invitationRef, name, delegationInfo, notes, checkIn: { at, by (email petugas), identityNote } | null }`. Query invalid → `422`.
- `POST /admin/guests` — ADMIN, DEVELOPER (+CSRF). Body `guestCreateRequestSchema`: `name` 2–120, `invitationRef` opsional (huruf/angka/minus, dinormalisasi huruf besar, ≤32; kosong → server membuat `TAMU-XXXXXX` tanpa 0/O/1/I), `delegationInfo` ≤160, `notes` ≤300. `201 { data: GuestView }`; kode dipakai → `409 INVITATION_REF_TAKEN` + `fieldErrors.invitationRef`. Audit `GUEST_CREATED` (id saja, tanpa nama).
- `POST /admin/guests/:id/check-in` — ADMIN, DEVELOPER, SCANNER (+CSRF). Body `{ identityNote: 3–300 }` (cara verifikasi identitas, wajib). `201 { data: GuestView }` + audit `GUEST_CHECKED_IN`. Sudah check-in → `409 { error: { code: "ALREADY_CHECKED_IN", ... }, data: GuestView }` (waktu & petugas asli) + audit `GUEST_CHECK_IN_DUPLICATE`; tidak menulis kehadiran baru. Check-in bersamaan aman: `GuestAttendance.guestId` UNIQUE → tepat satu catatan. ID bukan UUID → `422`; tamu tidak ada di acara → `404 GUEST_NOT_FOUND`.
- Belum: edit/hapus tamu, impor CSV, benefit tamu (F09-T03).

### Scanner check-in (F09-T01) — `/admin/check-in`

ADMIN, DEVELOPER, SCANNER (+CSRF). `Cache-Control: no-store`. Acara = event terbaru.

- `POST /admin/check-in/scan` body `{ code }` (3–200 karakter). Hanya membaca. `200 { data: CheckInScanView }` = `{ verdict: READY|ALREADY_CHECKED_IN|NOT_PAID|TICKET_REVOKED|NOT_FOUND, method: qr|manual, requiresIdentityNote, subject: { kind: participant|guest, ref, name, contactName, category, members, delegation } | null, checkIn: { at, by, identityNote } | null }`. Kode: `HPT1.<token>` (tiket peserta), `HPG1.<token>` (undangan tamu), `REG-XXXXXXXX` (manual), kode undangan tamu (manual). Audit `CHECK_IN_SCANNED`.
- `POST /admin/check-in/confirm` body `{ code, identityNote? }`. Server me-resolve ulang kode. Berhasil → `201 { data: CheckInScanView }` + audit `PARTICIPANT_CHECKED_IN`/`GUEST_CHECKED_IN`. Catatan identitas wajib untuk tamu dan kode manual → `422 IDENTITY_NOTE_REQUIRED`. Ditolak → `409 { error: { code: ALREADY_CHECKED_IN|NOT_PAID|TICKET_REVOKED }, data: CheckInScanView }` atau `404 { error: { code: NOT_FOUND } }` + audit `CHECK_IN_DUPLICATE`/`CHECK_IN_REJECTED`. Peserta: hanya tiket ISSUED dari registrasi CONFIRMED; satu kehadiran per tiket (UNIQUE + row lock) sehingga scan bersamaan menghasilkan satu catatan.

### Peserta (F08-T02) — `/admin/participants`

ADMIN, DEVELOPER (SCANNER 403). `Cache-Control: no-store`.

- `GET /admin/participants?q=&status=all|awaiting-payment|awaiting-review|confirmed|checked-in|expired|cancelled&category=all|TOURNAMENT|FUN_MATCH&offset=0&limit=25` → `200 { data: { items: ParticipantListItem[], matched, stats: { total, awaitingPayment, awaitingReview, confirmed, checkedIn, categories: [{ type, title, quota, confirmed, held }] } } }`. `stage` dihitung server (PENDING yang lewat batas = EXPIRED). Cari di nomor, nama, tim, email, instansi, nama pemain.
- `GET /admin/participants/:id` → `ParticipantDetailView` (data + `payments[].proofs[]`, `ticket`, `checkIn`, `emails[]` dengan `previewOnly`). Tidak ditemukan → `404 PARTICIPANT_NOT_FOUND`.
- `GET /admin/participants/:id` juga memuat `cancellation { at, by, reason } | null` (dari audit log) dan `actions { canCancel, cancelBlockedReason, canDelete, deleteBlockedReason }` (OWN-1208-1).
- `POST /admin/participants/:id/cancel` (+CSRF) body `{ reason }` (5–300) → `200 { data: { publicRef, refundToHandle } }`. Status CANCELLED, slot kembali, tiket ISSUED → REVOKED, attempt terbuka → CANCELLED, bukti PENDING → REJECTED, email QUEUED → CANCELLED; attempt PAID tetap PAID (`refundToHandle: true`, refund manual). Audit `PARTICIPANT_CANCELLED`. Sudah dibatalkan → `409 ALREADY_CANCELLED`; sudah check-in → `409 ALREADY_CHECKED_IN`.
- `POST /admin/participants/:id/delete` (+CSRF) body `{ reason }` → `200 { data: { publicRef } }`. Hanya untuk pendaftaran yang tidak pernah PAID/REFUNDED, tanpa bukti APPROVED, tiket, atau benefit; selain itu `409 HAS_PAYMENT_RECORDS`. Menghapus bukti, attempt, outbox, anggota tim, screenshot follow dan file privatnya. Audit `PARTICIPANT_DELETED` tanpa nama/email/WA.
- `POST /admin/participants/:id/resend-ticket` (+CSRF) → `202 { data: { queued: true } }` (antre TICKET_RESEND, audit `TICKET_RESEND_QUEUED`) atau `200 { queued: false }` bila email tiket masih antre; tiket belum terbit/dibatalkan → `409 TICKET_NOT_ISSUED`.

### Ringkasan (F08-T01) — `GET /admin/dashboard`

ADMIN, DEVELOPER, SCANNER. `Cache-Control: no-store`. `200 { data: AdminDashboardView }` = `{ scope: full|door, event: { title, status, eventDate, venue, technicalMeetingAt }, attendance: { participants: { checkedIn, expected }, guests: { checkedIn, total } }, full }`. `full` (null untuk SCANNER) = `{ paymentMode, categories: [{ type, title, active, state, priceIdr, quota, confirmed, held, remaining }], revenue: { verifiedIdr (PAID saja), pendingIdr, pendingCount, oldestPendingAt }, registrations: { total, awaitingPayment, awaitingReview, confirmed }, tickets: { issued, delivered, undelivered, failed }, failedEmails, recent: ParticipantListItem[5] }`. Tanpa acara → `404 EVENT_NOT_CONFIGURED`.

### Tiket admin — `/admin/tickets`

ADMIN, DEVELOPER (SCANNER 403). `Cache-Control: no-store`.

- `GET /admin/tickets?q=&status=all|undelivered|checked-in|revoked&offset=0&limit=25` → `200 { data: { items: TicketListItem[], matched, stats: { issued, delivered, undelivered, failed, checkedIn, revoked }, technicalMeetingAt } }`. `delivery.state` dari email tiket terakhir: `SENT` (benar terkirim), `PREVIEW` (pratinjau dev), `QUEUED`, `FAILED` (+`attempts`, `lastError`), `CANCELLED`, `NONE`. `undelivered` = tiket aktif, belum hadir, tanpa email tiket yang benar terkirim.
- `POST /admin/tickets/:registrationId/resend` (+CSRF) → `202 { queued: true }` / `200 { queued: false }` (masih antre) / `409 TICKET_NOT_ISSUED` / `404 TICKET_NOT_FOUND`. Audit `TICKET_RESEND_QUEUED`.
- `POST /admin/tickets/:registrationId/reissue` (+CSRF) body `{ reason: 5–300 }` → `200 { data: { publicRef } }`: token QR baru dalam satu transaksi (QR lama tidak dikenal scanner), email tiket antre dibatalkan, `TICKET_DELIVERY` baru diantrikan, audit `TICKET_REISSUED` (alasan di `reason`). Sudah check-in → `409 TICKET_CHECKED_IN`; tiket dibatalkan/belum terbit → `409 TICKET_NOT_ISSUED`.

## Implemented platform behavior

- Every request handled by the main application receives an `x-request-id`; authorization and cookie headers are redacted from structured logs.
- Unknown routes return `404 NOT_FOUND` in the standard envelope.
- Semua `POST/PUT/PATCH/DELETE` di `/api/v1` dengan header `Origin`/`Referer` selain `FRONTEND_ORIGIN` ditolak `403 ORIGIN_REJECTED`.
- `429` menyertakan header `Retry-After` (detik).
- Database tidak terjangkau (Prisma P1001/P1002/P1017 atau gagal inisialisasi) → `503 DATABASE_UNAVAILABLE` + `Retry-After: 30`, tanpa detail host/port; detail hanya di log server.
- Zod request validation returns `422 VALIDATION_ERROR` with field-level messages and never echoes submitted values.
- Malformed JSON returns `400 INVALID_JSON`; JSON above the route limit returns `413 PAYLOAD_TOO_LARGE`.
- Unexpected errors are logged server-side and return a generic `500 INTERNAL_ERROR` message.

## Planned contracts

- Public: event, registration, participant access exchange, payment proof, checkout, ticket and Midtrans webhook.
- Admin: dashboard, participants, payments, proofs, tickets, check-in, benefits, guests, reports and event settings.
- Developer: Midtrans readiness/adapter (F10-T03).

Endpoints move from planned to implemented only when routes, authorization, validation and tests exist. See `IMPLEMENTATION_PLAN.md` for task ownership.

## Venue: alamat & Google Maps (2026-12-08)

`PUT /admin/event/schedule` menerima `venueAddress` (string ≤300, opsional) dan `venueMapsUrl` (kosong atau link https Google Maps: `maps.app.goo.gl/...`, `google.com/maps/...`; selain itu 422). `EventScheduleView` (publik, status, tiket, admin) memuat `venueAddress` dan `venueMapsUrl` (null bila kosong).

### Kuota berbasis bukti bayar + notifikasi panitia (OWN-1209, 2026-12-09)

- Slot terpakai = CONFIRMED, NEEDS_REVIEW, atau PENDING dengan attempt `PENDING_VERIFICATION`. Mengisi formulir saja tidak memakan slot; `stats.categories[].held` dan dashboard `held` kini berarti "menunggu verifikasi bukti".
- `POST /registrations/me/proof`: bila slot kategori penuh (tidak termasuk pendaftar itu sendiri) → `409 CATEGORY_FULL` (dicek di bawah lock baris Category).
- `RegistrationStatusView.slots`: `{ left, full } | null` selama pembayaran manual diharapkan; `canUploadProof` false saat `full`.
- Setiap bukti tersimpan (bila `ADMIN_NOTIFY_EMAILS` terisi) membuat outbox `ADMIN_PAYMENT_NOTIFICATION` (`admin-proof:<proofId>`) dalam transaksi yang sama; worker mengirim satu email ke semua alamat panitia (tanpa file bukti, link `/admin/payments`). Dilewati bila bukti sudah ditinjau. Migration `20261209020000_admin_payment_notification`.

### Laporan (OWN-1208-2, 2026-12-09) — `/admin/reports`

ADMIN/DEVELOPER (SCANNER 403, tanpa sesi 401), `Cache-Control: no-store`, hanya acara terbaru.

- `GET /admin/reports` → `AdminReportView` (contracts): `event`, `generatedAt`, `categories[]` (kuota, pendaftar, menunggu bayar, menunggu verifikasi, lunas, hadir, dibatalkan), `participants[]` (tahap, nominal tiket/biaya admin, referensi bank, check-in, `refundToHandle`), `finance` (terverifikasi, tiket, biaya admin, per kategori, per delegasi, menunggu verifikasi, refund, `netIdr`), `benefits`, `guests`.
- `GET /admin/reports/:kind.csv`, `kind` = `participants` | `finance` | `benefits` | `guests` (lainnya 422). `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="laporan-<kind>-YYYY-MM-DD.csv"`. Format: BOM UTF-8, pemisah `;`, baris CRLF, header berbahasa Indonesia, waktu WIB; sel teks yang diawali `= + - @` tab/CR diberi awalan `'` (anti formula injection). Setiap unduhan dicatat audit `REPORT_EXPORTED` (entityType `Report`, entityId = kind).


### Batalkan (undo) check-in (OWN-1209-3, 2026-12-09) — `POST /admin/check-in/undo`

ADMIN/DEVELOPER/SCANNER, CSRF, `no-store`. Body `{ code, reason }`: `code` = QR tiket/undangan, nomor registrasi atau kode undangan; `reason` 3–300 karakter.

- 200 → `CheckInScanView` terbaru (biasanya `READY` lagi, `checkIn: null`).
- 403 `UNDO_NOT_ALLOWED`: SCANNER hanya boleh membatalkan check-in yang ia catat sendiri, maksimal `SCANNER_UNDO_WINDOW_MINUTES` (5) menit. ADMIN/DEVELOPER kapan saja.
- 409 `NOT_CHECKED_IN` (belum/tidak ada check-in), 409 `BENEFIT_TAKEN` (ada `BenefitRedemption`), 404 `NOT_FOUND`, 422 alasan kosong.
- Baris `Attendance`/`GuestAttendance` dihapus di bawah lock baris Ticket/Guest (sama dengan `/confirm`). Audit `CHECK_IN_UNDONE`: `reason`, `oldValues.checkedInAt` + `checkedInById`, `newValues.role`.
- `ParticipantDetailView.actions` menambah `canUndoCheckIn` + `undoCheckInBlockedReason`. Pembatalan pendaftaran yang sudah check-in tetap ditolak sampai check-in dibatalkan dulu.

