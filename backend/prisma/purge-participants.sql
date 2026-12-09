-- Reset SEMUA data peserta & tamu sebelum launch (OWN-1209-4), versi SQL langsung.
-- Setara dengan `npm run purge:participants -w backend`, untuk dijalankan owner di Console service
-- `postgres`:  psql -U ridho -d novara_hipmi   (setelah backup).
-- Tetap aman: AdminUser/AdminSession, Event, EventSchedule, Category, CategoryBenefit,
-- PaymentSettings (QRIS) dan AuditLog. File bukti di PRIVATE_UPLOAD_DIR tidak ikut terhapus.

-- ===== BAGIAN 1: PRATINJAU (hanya membaca) =====
SELECT current_database() AS db, current_user AS role;
SELECT
  (SELECT count(*) FROM "Registration")      AS pendaftaran,
  (SELECT count(*) FROM "TeamMember")        AS anggota_tim,
  (SELECT count(*) FROM "FollowProof")       AS bukti_follow,
  (SELECT count(*) FROM "PaymentAttempt")    AS pembayaran,
  (SELECT count(*) FROM "PaymentProof")      AS bukti_transfer,
  (SELECT count(*) FROM "Ticket")            AS tiket,
  (SELECT count(*) FROM "Attendance")        AS checkin_peserta,
  (SELECT count(*) FROM "BenefitRedemption") AS benefit,
  (SELECT count(*) FROM "EmailOutbox")       AS email,
  (SELECT count(*) FROM "Guest")             AS tamu,
  (SELECT count(*) FROM "GuestAttendance")   AS checkin_tamu,
  (SELECT count(*) FROM "WebhookEvent")      AS webhook;
SELECT "publicRef", status, "createdAt" FROM "Registration" ORDER BY "createdAt";

-- ===== BAGIAN 2: HAPUS (satu transaksi; belum permanen sampai COMMIT) =====
BEGIN;
SET LOCAL lock_timeout = '15s';
LOCK TABLE "Registration", "PaymentAttempt", "PaymentProof", "Guest" IN SHARE ROW EXCLUSIVE MODE;

INSERT INTO "AuditLog" ("id", "eventType", "entityType", "reason", "oldValues", "newValues")
SELECT gen_random_uuid(), 'PARTICIPANT_DATA_PURGED', 'Database', 'Reset data peserta dan tamu sebelum launch',
  jsonb_build_object(
    'registrations',      (SELECT count(*) FROM "Registration"),
    'teamMembers',        (SELECT count(*) FROM "TeamMember"),
    'followProofs',       (SELECT count(*) FROM "FollowProof"),
    'paymentAttempts',    (SELECT count(*) FROM "PaymentAttempt"),
    'paymentProofs',      (SELECT count(*) FROM "PaymentProof"),
    'tickets',            (SELECT count(*) FROM "Ticket"),
    'attendances',        (SELECT count(*) FROM "Attendance"),
    'benefitRedemptions', (SELECT count(*) FROM "BenefitRedemption"),
    'emailOutbox',        (SELECT count(*) FROM "EmailOutbox"),
    'guests',             (SELECT count(*) FROM "Guest"),
    'guestAttendances',   (SELECT count(*) FROM "GuestAttendance"),
    'webhookEvents',      (SELECT count(*) FROM "WebhookEvent")
  ),
  '{"source": "sql:purge-participants"}'::jsonb;

DELETE FROM "BenefitRedemption";
DELETE FROM "Attendance";
DELETE FROM "GuestAttendance";
DELETE FROM "Ticket";
DELETE FROM "PaymentProof";
DELETE FROM "PaymentAttempt";
DELETE FROM "EmailOutbox";
DELETE FROM "FollowProof";
DELETE FROM "TeamMember";
DELETE FROM "Registration";
DELETE FROM "Guest";
DELETE FROM "WebhookEvent";

-- Periksa: kolom data peserta harus 0; admin/acara/kategori/pengaturan tetap terisi.
SELECT
  (SELECT count(*) FROM "Registration") + (SELECT count(*) FROM "PaymentAttempt") + (SELECT count(*) FROM "PaymentProof")
    + (SELECT count(*) FROM "Ticket") + (SELECT count(*) FROM "Attendance") + (SELECT count(*) FROM "EmailOutbox")
    + (SELECT count(*) FROM "Guest") + (SELECT count(*) FROM "GuestAttendance") + (SELECT count(*) FROM "BenefitRedemption")
    + (SELECT count(*) FROM "TeamMember") + (SELECT count(*) FROM "FollowProof") + (SELECT count(*) FROM "WebhookEvent") AS sisa_data_peserta,
  (SELECT count(*) FROM "AdminUser")       AS admin,
  (SELECT count(*) FROM "Event")           AS acara,
  (SELECT count(*) FROM "Category")        AS kategori,
  (SELECT count(*) FROM "PaymentSettings") AS pengaturan_bayar;

-- ===== BAGIAN 3: putuskan =====
-- Bila sisa_data_peserta = 0 dan admin/acara/kategori/pengaturan_bayar sesuai: ketik  COMMIT;
-- Bila ada yang aneh atau muncul ERROR:                                          ketik  ROLLBACK;
