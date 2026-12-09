import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { registrationCreateRequestSchema } from "@hipmi/contracts";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/auth/auth-service.js";
import { hashPassword } from "../src/auth/password.js";
import { PrismaAuditRecorder, PrismaAuthRepository } from "../src/auth/prisma-auth-repository.js";
import { readConfig } from "../src/config.js";
import { assertDatabaseTarget } from "../src/infrastructure/database-target.js";
import { createPrismaClient, type Database } from "../src/infrastructure/prisma.js";
import { PrivateStorage } from "../src/infrastructure/private-storage.js";
import { PaymentReviewService } from "../src/modules/payments/payment-review.js";
import { PrismaPaymentModeWriter, readManualBank, readManualQris } from "../src/modules/payment-settings/payment-settings.js";
import { BANK_SCOPE, PrismaStepUpRepository, StepUpService } from "../src/modules/step-up/step-up.js";
import { RegistrationService } from "../src/modules/registrations/registrations.js";
import { TicketCrypto, hashTicketToken } from "../src/modules/tickets/ticket-crypto.js";
import { PrismaGuestRepository } from "../src/modules/guests/guests.js";
import { EmailRenderer } from "../src/modules/email/email-renderer.js";
import type { MailMessage, MailTransport } from "../src/modules/email/mail-transport.js";
import { MAX_ATTEMPTS, OutboxWorker } from "../src/modules/email/outbox-worker.js";

const url = process.env.TEST_DATABASE_URL;
const SECRET = "integration-test-secret-longer-than-32-characters";
const ORIGIN = "http://localhost:3001";
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(200, 32)]);
const BANK = { bankName: "Bank Uji", accountNumber: "1234567890", accountHolder: "Panitia Uji", notes: "" };

describe.skipIf(!url)("manual payment: proof upload and admin review (test database)", () => {
  let db: Database;
  let dir = "";
  let storage: PrivateStorage;
  let registrations: RegistrationService;
  let review: PaymentReviewService;
  let tickets: TicketCrypto;
  let eventId = "";
  let adminId = "";
  let developerId = "";
  const developerPassword = "integration-developer-qris";
  const adminEmail = `it-review-${Date.now()}@example.test`;
  const adminPassword = "integration-review-password";

  /** Registers and uploads both Instagram follow screenshots (required before a payment proof). */
  const register = async (email: string) => {
    const result = await registrations.create(
      registrationCreateRequestSchema.parse({
        categoryType: "FUN_MATCH",
        contactName: "Peserta Uji",
        email,
        whatsapp: "0812-3456-7890",
        delegationType: "EXTERNAL",
        institution: "Umum",
        consent: true,
        idempotencyKey: randomUUID()
      })
    );
    for (const account of ["HIPMI_PT_UNJ", "SKITRAW"] as const) {
      await registrations.uploadFollowProof({ token: result.view.accessToken, account, bytes: PNG, declaredType: "image/png" });
    }
    return result;
  };
  const attemptOf = (publicRef: string) =>
    db.paymentAttempt.findFirstOrThrow({ where: { registration: { publicRef } }, include: { proofs: { orderBy: { version: "asc" } }, registration: true } });

  beforeAll(async () => {
    const target = assertDatabaseTarget(url, "test");
    if (!target.disposable) throw new Error("Integration test ditolak: database test harus disposable.");
    db = createPrismaClient(url as string);
    dir = await mkdtemp(path.join(tmpdir(), "hipmi-proofs-"));
    storage = new PrivateStorage(dir);
    tickets = TicketCrypto.forTests(randomBytes(32));
    registrations = new RegistrationService({ db, secret: SECRET, holdHours: 24, storage, tickets });
    review = new PaymentReviewService(db, { holdHours: 24, tickets });
    adminId = (await db.adminUser.create({ data: { email: adminEmail, passwordHash: await hashPassword(adminPassword), role: "ADMIN" } })).id;
    developerId = (
      await db.adminUser.create({
        data: {
          email: `it-qris-${Date.now()}@example.test`,
          passwordHash: await hashPassword("unused-account-password"),
          role: "DEVELOPER",
          developerCredential: { create: { passwordHash: await hashPassword(developerPassword) } }
        }
      })
    ).id;
  });

  beforeEach(async () => {
    const event = await db.event.create({
      data: {
        slug: `it-pay-${Date.now()}`,
        title: "Integration payments",
        status: "PUBLISHED",
        paymentSettings: { create: { activeMode: "MANUAL", manualBankConfig: BANK } },
        categories: { create: [{ type: "FUN_MATCH", title: "Fun Match", priceIdr: 175000, quota: 10, active: true }] }
      }
    });
    eventId = event.id;
  });

  afterEach(async () => {
    await db.emailOutbox.deleteMany({ where: { registration: { eventId } } });
    await db.ticket.deleteMany({ where: { registration: { eventId } } });
    await db.paymentProof.deleteMany({ where: { paymentAttempt: { registration: { eventId } } } });
    await db.paymentAttempt.deleteMany({ where: { registration: { eventId } } });
    await db.registration.deleteMany({ where: { eventId } });
    await db.guest.deleteMany({ where: { eventId } });
    await db.event.delete({ where: { id: eventId } });
  });

  afterAll(async () => {
    if (!db) return;
    await db.auditLog.deleteMany({ where: { actorId: { in: [adminId, developerId] } } });
    await db.adminSession.deleteMany({ where: { adminId: { in: [adminId, developerId] } } });
    await db.adminUser.deleteMany({ where: { id: { in: [adminId, developerId] } } });
    await db.$disconnect();
    await rm(dir, { recursive: true, force: true });
  });

  it("accepts only real PNG/JPEG/PDF, versions proofs, holds the slot during verification", async () => {
    const { view } = await register("a@example.test");
    const token = view.accessToken;
    const before = await registrations.statusByToken(token);
    expect(before).toMatchObject({ paymentInstructions: BANK, latestProof: null, canUploadProof: true });

    await expect(registrations.uploadProof({ token, bytes: Buffer.from("not an image at all"), declaredType: "image/png", fileName: "x.png" })).rejects.toMatchObject({ code: "PROOF_TYPE_INVALID" });
    await expect(registrations.uploadProof({ token, bytes: PDF, declaredType: "image/png", fileName: "x.png" })).rejects.toMatchObject({ code: "PROOF_TYPE_INVALID" });
    expect(await readdir(path.join(dir, "proofs")).catch(() => [])).toEqual([]); // nothing stored for rejected files

    await registrations.uploadProof({ token, bytes: PNG, declaredType: "image/png", fileName: "..\\..\\bukti%20bca.png" });
    await registrations.uploadProof({ token, bytes: PDF, declaredType: "application/pdf", fileName: "mutasi.pdf" });
    const attempt = await attemptOf(view.publicRef);
    expect(attempt.status).toBe("PENDING_VERIFICATION");
    expect(attempt.registration.reservationExpiresAt).toBeNull();
    expect(attempt.proofs.map((proof) => [proof.version, proof.status, proof.mimeType, proof.originalName])).toEqual([
      [1, "SUPERSEDED", "image/png", "bukti bca.png"],
      [2, "PENDING", "application/pdf", "mutasi.pdf"]
    ]);
    expect(attempt.proofs[0]?.privateStorageKey).toMatch(/^proofs\/[0-9a-f-]{36}\.png$/);
    expect((await registrations.statusByToken(token))?.latestProof).toMatchObject({ version: 2, status: "PENDING" });
  });

  it("the proof upload takes the slot: the last slot goes to exactly one of concurrent uploads, a rejection frees it", async () => {
    await db.category.updateMany({ where: { eventId }, data: { quota: 1 } });
    const people = await Promise.all(["s1", "s2", "s3", "s4"].map((name) => register(`${name}@example.test`)));
    // Signing up alone took no slot, so all four could register and still see one slot left.
    expect((await registrations.statusByToken(people[0]?.view.accessToken ?? ""))?.slots).toEqual({ left: 1, full: false });

    const uploads = await Promise.allSettled(
      people.map((person) => registrations.uploadProof({ token: person.view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "s.png" }))
    );
    expect(uploads.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(uploads.flatMap((result) => (result.status === "rejected" ? [(result.reason as { code: string }).code] : []))).toEqual(Array(3).fill("CATEGORY_FULL"));
    const winner = people[uploads.findIndex((result) => result.status === "fulfilled")];
    const loser = people[uploads.findIndex((result) => result.status === "rejected")];
    expect(await db.paymentProof.count({ where: { paymentAttempt: { registration: { eventId } } } })).toBe(1);
    expect(await registrations.statusByToken(loser?.view.accessToken ?? "")).toMatchObject({ canUploadProof: false, slots: { left: 0, full: true } });
    // The winner keeps its own slot and may still replace its proof while under review.
    expect((await registrations.statusByToken(winner?.view.accessToken ?? ""))?.slots).toEqual({ left: 0, full: false });
    await registrations.uploadProof({ token: winner?.view.accessToken ?? "", bytes: PNG, declaredType: "image/png", fileName: "s2.png" });

    const attempt = await attemptOf(winner?.view.publicRef ?? "");
    await review.reject({ attemptId: attempt.id, proofId: attempt.proofs.at(-1)?.id ?? "", reason: "Nominal tidak sesuai", adminId });
    expect(await registrations.statusByToken(loser?.view.accessToken ?? "")).toMatchObject({ canUploadProof: true, slots: { left: 1, full: false } });
    await registrations.uploadProof({ token: loser?.view.accessToken ?? "", bytes: PNG, declaredType: "image/png", fileName: "s3.png" });
    await expect(registrations.uploadProof({ token: winner?.view.accessToken ?? "", bytes: PNG, declaredType: "image/png", fileName: "s4.png" })).rejects.toMatchObject({ code: "CATEGORY_FULL" });
  });

  it("organizer notice: one email per uploaded proof to ADMIN_NOTIFY_EMAILS, without the proof file; skipped once reviewed", async () => {
    const notifying = new RegistrationService({ db, secret: SECRET, holdHours: 24, storage, tickets, notifyAdminsOnProof: true });
    const { view } = await register("notify@example.test");
    const notices = () => db.emailOutbox.findMany({ where: { registration: { publicRef: view.publicRef }, kind: "ADMIN_PAYMENT_NOTIFICATION" }, orderBy: { createdAt: "asc" } });
    await notifying.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "rahasia-bukti.png" });
    expect(await notices()).toHaveLength(1);
    await notifying.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "rahasia-bukti-2.png" });
    const rows = await notices();
    expect(rows).toHaveLength(2);
    // Without the option (env empty) nothing is queued.
    const quiet = await register("quiet@example.test");
    await registrations.uploadProof({ token: quiet.view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "q.png" });
    expect(await db.emailOutbox.count({ where: { registration: { publicRef: quiet.view.publicRef }, kind: "ADMIN_PAYMENT_NOTIFICATION" } })).toBe(0);

    const organizers = ["panitia1@example.test", "panitia2@example.test"];
    const renderer = new EmailRenderer(db, { siteUrl: "https://hipmi.example.test/", accessTokenFor: (key) => registrations.accessTokenFor(key), tickets, adminNotifyEmails: organizers });
    const row = rows[1] ?? rows[0];
    const rendered = await renderer.render({ id: row?.id ?? "", kind: "ADMIN_PAYMENT_NOTIFICATION", registrationId: row?.registrationId ?? null, guestId: null });
    if (!("message" in rendered)) throw new Error(`skipped: ${rendered.skip}`);
    expect(rendered.message.to).toBe(organizers.join(", "));
    expect(rendered.message.subject).toContain(view.publicRef);
    expect(rendered.message.html).toContain("https://hipmi.example.test/admin/payments");
    expect(rendered.message.html).toContain("Bukti ke-2");
    expect(rendered.message.html).not.toContain("rahasia-bukti");
    expect(rendered.message.attachments.filter((file) => file.cid !== "event-header")).toHaveLength(0);
    expect(rendered.message.html).not.toContain("akses=");

    const unset = new EmailRenderer(db, { siteUrl: "https://hipmi.example.test/", accessTokenFor: (key) => registrations.accessTokenFor(key), tickets });
    expect(await unset.render({ id: row?.id ?? "", kind: "ADMIN_PAYMENT_NOTIFICATION", registrationId: row?.registrationId ?? null, guestId: null })).toEqual({ skip: "ADMIN_NOTIFY_EMAILS belum diisi" });
    const attempt = await attemptOf(view.publicRef);
    await review.reject({ attemptId: attempt.id, proofId: attempt.proofs.at(-1)?.id ?? "", reason: "Nominal tidak sesuai", adminId });
    expect(await renderer.render({ id: row?.id ?? "", kind: "ADMIN_PAYMENT_NOTIFICATION", registrationId: row?.registrationId ?? null, guestId: null })).toEqual({ skip: "bukti sudah ditinjau" });
  });

  it("refuses uploads without official bank details, after expiry, and for unknown tokens", async () => {
    const { view } = await register("b@example.test");
    await db.paymentSettings.update({ where: { eventId }, data: { manualBankConfig: { bankName: "x" } } }); // malformed = not configured
    expect((await registrations.statusByToken(view.accessToken))?.paymentInstructions).toBeNull();
    await expect(registrations.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "a.png" })).rejects.toMatchObject({ code: "PAYMENT_NOT_CONFIGURED" });
    await db.paymentSettings.update({ where: { eventId }, data: { manualBankConfig: BANK } });
    await db.registration.update({ where: { publicRef: view.publicRef }, data: { reservationExpiresAt: new Date(Date.now() - 1000) } });
    await expect(registrations.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "a.png" })).rejects.toMatchObject({ code: "RESERVATION_EXPIRED" });
    await expect(registrations.uploadProof({ token: "x".repeat(43), bytes: PNG, declaredType: "image/png", fileName: "a.png" })).rejects.toMatchObject({ code: "NO_ACCESS" });
  });

  it("reject → resubmit → approve exactly once; outdated proofs and reused bank references are refused", async () => {
    const { view } = await register("c@example.test");
    const token = view.accessToken;
    await registrations.uploadProof({ token, bytes: PNG, declaredType: "image/png", fileName: "1.png" });
    let attempt = await attemptOf(view.publicRef);
    const first = attempt.proofs[0]?.id ?? "";

    await review.reject({ attemptId: attempt.id, proofId: first, reason: "Nominal tidak sesuai", adminId });
    attempt = await attemptOf(view.publicRef);
    expect(attempt.status).toBe("REJECTED");
    expect(attempt.registration.reservationExpiresAt).not.toBeNull();
    const rejectedStatus = await registrations.statusByToken(token);
    expect(rejectedStatus).toMatchObject({ status: "PENDING", canUploadProof: true, latestProof: { status: "REJECTED", rejectionReason: "Nominal tidak sesuai" } });
    await expect(review.approve({ attemptId: attempt.id, proofId: first, bankReference: "", adminId })).rejects.toMatchObject({ code: "ALREADY_DECIDED" });

    await registrations.uploadProof({ token, bytes: PNG, declaredType: "image/png", fileName: "2.png" });
    attempt = await attemptOf(view.publicRef);
    const second = attempt.proofs[1]?.id ?? "";
    await expect(review.approve({ attemptId: attempt.id, proofId: first, bankReference: "", adminId })).rejects.toMatchObject({ code: "PROOF_OUTDATED" });

    const results = await Promise.allSettled([1, 2, 3].map(() => review.approve({ attemptId: attempt.id, proofId: second, bankReference: "MUTASI-001", adminId })));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.flatMap((result) => (result.status === "rejected" ? [(result.reason as { code: string }).code] : []))).toEqual(["ALREADY_DECIDED", "ALREADY_DECIDED"]);

    attempt = await attemptOf(view.publicRef);
    expect(attempt).toMatchObject({ status: "PAID", reviewedById: adminId });
    expect(attempt.registration).toMatchObject({ status: "CONFIRMED", reservationExpiresAt: null });
    expect(attempt.proofs.map((proof) => proof.status)).toEqual(["REJECTED", "APPROVED"]);
    expect((await db.emailOutbox.findMany({ where: { registrationId: attempt.registrationId }, orderBy: { createdAt: "asc" } })).map((row) => row.kind).sort()).toEqual(["PAYMENT_REJECTED", "REGISTRATION_CONFIRMATION", "TICKET_DELIVERY"]);
    // Exactly one ticket, opaque QR, only its hash + ciphertext stored.
    const ticket = await registrations.ticketByToken(token);
    expect(ticket?.payload).toMatch(/^HPT1\.[A-Za-z0-9_-]{43}$/);
    const stored = await db.ticket.findUniqueOrThrow({ where: { registrationId: attempt.registrationId } });
    expect(stored).toMatchObject({ status: "ISSUED", tokenHash: hashTicketToken(ticket?.payload.slice(5) ?? "") });
    expect(Buffer.from(stored.encryptedToken).toString("utf8")).not.toContain(ticket?.payload.slice(5) ?? "x");
    expect(JSON.stringify(ticket)).not.toContain("c@example.test");
    const paidStatus = await registrations.statusByToken(token);
    expect(paidStatus).toMatchObject({ status: "CONFIRMED", canUploadProof: false, paymentInstructions: null });
    await expect(registrations.uploadProof({ token, bytes: PNG, declaredType: "image/png", fileName: "3.png" })).rejects.toMatchObject({ code: "ALREADY_PAID" });

    // The same bank transfer cannot confirm a second payment.
    const other = await register("d@example.test");
    await registrations.uploadProof({ token: other.view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "d.png" });
    const otherAttempt = await attemptOf(other.view.publicRef);
    await expect(review.approve({ attemptId: otherAttempt.id, proofId: otherAttempt.proofs[0]?.id ?? "", bankReference: "MUTASI-001", adminId })).rejects.toMatchObject({ code: "BANK_REFERENCE_USED" });
    expect((await attemptOf(other.view.publicRef)).status).toBe("PENDING_VERIFICATION");

    const queue = await review.list({ status: "PENDING_VERIFICATION", q: "", offset: 0, limit: 50 });
    expect(queue.items.map((item) => item.registration.publicRef)).toEqual([other.view.publicRef]);
    expect(queue.counts).toEqual({ PENDING_VERIFICATION: 1, PAID: 1, REJECTED: 0 });
  });

  it("revokes a mistaken approval: back to pending with a fresh hold, reference released, re-upload possible", async () => {
    const { view } = await register("revoke@example.test");
    await registrations.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "r.png" });
    let attempt = await attemptOf(view.publicRef);
    await review.approve({ attemptId: attempt.id, proofId: attempt.proofs[0]?.id ?? "", bankReference: "MUTASI-REVOKE", adminId });

    const firstTicket = await registrations.ticketByToken(view.accessToken);
    expect(firstTicket).not.toBeNull();
    await expect(review.revokeApproval({ attemptId: attempt.id, reason: "Salah", adminId })).resolves.toMatchObject({ publicRef: view.publicRef });
    expect(await registrations.ticketByToken(view.accessToken)).toBeNull();
    expect((await db.ticket.findUniqueOrThrow({ where: { registrationId: attempt.registrationId } })).status).toBe("REVOKED");
    attempt = await attemptOf(view.publicRef);
    expect(attempt.status).toBe("REJECTED");
    expect(attempt.confirmedAt).toBeNull();
    expect(attempt.registration).toMatchObject({ status: "PENDING", confirmedAt: null });
    expect(attempt.registration.reservationExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    expect(attempt.proofs[0]).toMatchObject({ status: "REJECTED", rejectionReason: "Persetujuan dibatalkan: Salah", verifiedBankReference: null });
    expect(await db.auditLog.count({ where: { entityId: attempt.id, eventType: "PAYMENT_APPROVAL_REVOKED" } })).toBe(1);
    await expect(review.revokeApproval({ attemptId: attempt.id, reason: "Lagi", adminId })).rejects.toMatchObject({ code: "NOT_APPROVED" });

    const status = await registrations.statusByToken(view.accessToken);
    expect(status).toMatchObject({ status: "PENDING", canUploadProof: true, latestProof: { status: "REJECTED" } });
    await registrations.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "r2.png" });
    attempt = await attemptOf(view.publicRef);
    // The released bank reference can confirm the corrected payment.
    await review.approve({ attemptId: attempt.id, proofId: attempt.proofs[1]?.id ?? "", bankReference: "MUTASI-REVOKE", adminId });
    expect((await attemptOf(view.publicRef)).registration.status).toBe("CONFIRMED");
    // Re-approval re-issues the ticket with a NEW token: the old QR no longer matches.
    const secondTicket = await registrations.ticketByToken(view.accessToken);
    expect(secondTicket?.payload).toMatch(/^HPT1\./);
    expect(secondTicket?.payload).not.toBe(firstTicket?.payload);
    expect(await db.ticket.count({ where: { registrationId: attempt.registrationId } })).toBe(1);
  });

  it("finds a registration by number + email only (no link needed)", async () => {
    const { view } = await register("lookup@example.test");
    expect(await registrations.lookup(view.publicRef, "lookup@example.test")).toBe(view.accessToken);
    expect(await registrations.lookup(view.publicRef, "orang-lain@example.test")).toBeNull();
    expect(await registrations.lookup("REG-ZZZZZZZZ", "lookup@example.test")).toBeNull();
  });

  it("QRIS: developer uploads (step-up), bank and QRIS coexist, QRIS alone lets participants pay, old images are removed", async () => {
    const stepUp = new StepUpService({ repository: new PrismaStepUpRepository(db) });
    const writer = new PrismaPaymentModeWriter(db, () => new Date(), storage);
    const grant = async () => (await stepUp.reauthenticate({ adminId: developerId, password: developerPassword, scope: BANK_SCOPE, ipHash: "it-qris" })).grantToken;
    const version = async () => (await db.paymentSettings.findUniqueOrThrow({ where: { eventId } })).version;
    const base = { adminId: developerId, ipHash: "it-qris" };
    await db.paymentSettings.update({ where: { eventId }, data: { manualBankConfig: { bankName: "x" } } }); // no valid channel
    const { view } = await register("qris@example.test");
    expect(await registrations.statusByToken(view.accessToken)).toMatchObject({ paymentInstructions: null, qris: null, canUploadProof: false });

    await expect(writer.updateQris({ ...base, expectedVersion: await version(), grantToken: await grant(), image: { bytes: Buffer.from("bukan gambar"), declaredType: "image/png", merchantName: "Panitia" } })).rejects.toMatchObject({ code: "QRIS_TYPE_INVALID" });
    await expect(writer.updateQris({ ...base, expectedVersion: await version(), grantToken: await grant(), image: { bytes: PDF, declaredType: "application/pdf", merchantName: "Panitia" } })).rejects.toMatchObject({ code: "QRIS_TYPE_INVALID" });
    await expect(writer.updateQris({ ...base, expectedVersion: await version(), grantToken: undefined, image: { bytes: PNG, declaredType: "image/png", merchantName: "Panitia" } })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });

    const first = await writer.updateQris({ ...base, expectedVersion: await version(), grantToken: await grant(), image: { bytes: PNG, declaredType: "image/png", merchantName: "HIPMI PT UNJ (uji)" } });
    expect(first.qris?.merchantName).toBe("HIPMI PT UNJ (uji)");
    const stored = readManualQris((await db.paymentSettings.findUniqueOrThrow({ where: { eventId } })).manualBankConfig);
    expect(stored?.storageKey).toMatch(/^qris\//);
    expect(await readdir(path.join(dir, "qris"))).toHaveLength(1);

    // QRIS alone is enough for participants.
    const status = await registrations.statusByToken(view.accessToken);
    expect(status).toMatchObject({ paymentInstructions: null, qris: { merchantName: "HIPMI PT UNJ (uji)" }, canUploadProof: true });
    expect(await registrations.qrisForToken(view.accessToken)).toMatchObject({ storageKey: stored?.storageKey, mimeType: "image/png" });
    await registrations.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "qris.png" });

    // Saving the bank keeps the QRIS; replacing the QRIS keeps the bank and deletes the old image.
    await writer.updateBank({ ...base, expectedVersion: await version(), grantToken: await grant(), bank: BANK });
    let json = (await db.paymentSettings.findUniqueOrThrow({ where: { eventId } })).manualBankConfig;
    expect(readManualBank(json)).toEqual(BANK);
    expect(readManualQris(json)?.storageKey).toBe(stored?.storageKey);
    await writer.updateQris({ ...base, expectedVersion: await version(), grantToken: await grant(), image: { bytes: PNG, declaredType: "image/png", merchantName: "Ganti" } });
    json = (await db.paymentSettings.findUniqueOrThrow({ where: { eventId } })).manualBankConfig;
    expect(readManualBank(json)).toEqual(BANK);
    expect(readManualQris(json)?.storageKey).not.toBe(stored?.storageKey);
    expect(await readdir(path.join(dir, "qris"))).toHaveLength(1);

    // Remove: bank stays, image gone; removing again is refused.
    await writer.updateQris({ ...base, expectedVersion: await version(), grantToken: await grant() });
    json = (await db.paymentSettings.findUniqueOrThrow({ where: { eventId } })).manualBankConfig;
    expect(readManualQris(json)).toBeNull();
    expect(readManualBank(json)).toEqual(BANK);
    expect(await readdir(path.join(dir, "qris"))).toHaveLength(0);
    await expect(writer.updateQris({ ...base, expectedVersion: await version(), grantToken: await grant() })).rejects.toMatchObject({ code: "QRIS_NOT_SET" });
    expect(await db.auditLog.count({ where: { actorId: developerId, eventType: { in: ["PAYMENT_QRIS_CHANGED", "PAYMENT_QRIS_REMOVED"] } } })).toBe(3);
  });

  it("email outbox: renders current state, previews/sends once, skips obsolete mail, retries then fails", async () => {
    const delivered: MailMessage[] = [];
    let failNext = 0;
    const transport: MailTransport = {
      send: (message) => {
        if (failNext > 0) {
          failNext -= 1;
          return Promise.reject(new Error(`421 try later for ${message.to}`));
        }
        delivered.push(message);
        return Promise.resolve("smtp" as const);
      }
    };
    const renderer = new EmailRenderer(db, { siteUrl: "https://hipmi.example.test/", accessTokenFor: (key) => registrations.accessTokenFor(key), tickets });
    const worker = new OutboxWorker(db, transport, renderer, { batchSize: 50 });
    // The worker drains the whole (disposable) test outbox: retire rows left by earlier runs first.
    await db.emailOutbox.updateMany({ where: { status: { in: ["QUEUED", "PROCESSING"] } }, data: { status: "CANCELLED" } });
    const { view } = await register("mail@example.test");
    const outbox = () => db.emailOutbox.findMany({ where: { registration: { publicRef: view.publicRef } }, orderBy: { createdAt: "asc" } });

    // Registration confirmation: two overlapping workers still deliver it once.
    const [a, b] = await Promise.all([worker.runOnce(), worker.runOnce()]);
    expect(a.sent + b.sent).toBe(1);
    expect(delivered.filter((message) => message.to === "mail@example.test")).toHaveLength(1);
    expect(delivered[0]).toMatchObject({ to: "mail@example.test", subject: expect.stringContaining(view.publicRef) as unknown });
    expect(delivered[0]?.html).toContain(`https://hipmi.example.test/tiket#akses=${view.accessToken}`);
    // The unpaid confirmation must show the participant's registration number in the body, not only the subject.
    expect(delivered[0]?.html).toMatch(new RegExp(`Nomor pendaftaran[\\s\\S]*${view.publicRef}`));
    expect(delivered[0]?.text).toContain(view.publicRef);
    expect((await outbox())[0]).toMatchObject({ kind: "REGISTRATION_CONFIRMATION", status: "SENT", attempts: 1 });

    // Rejected, then approved before the worker ran: the rejection email is obsolete and skipped; the ticket email carries the QR.
    await registrations.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "a.png" });
    let attempt = await attemptOf(view.publicRef);
    await review.reject({ attemptId: attempt.id, proofId: attempt.proofs[0]?.id ?? "", reason: "Kurang <b>jelas</b>", adminId });
    await registrations.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "b.png" });
    attempt = await attemptOf(view.publicRef);
    await review.approve({ attemptId: attempt.id, proofId: attempt.proofs[1]?.id ?? "", bankReference: "", adminId });
    failNext = 1;
    const run = await worker.runOnce();
    expect(run).toMatchObject({ skipped: 1, retried: 1 });
    const rows = await outbox();
    expect(rows.find((row) => row.kind === "PAYMENT_REJECTED")).toMatchObject({ status: "CANCELLED", lastError: "Dilewati: penolakan sudah tidak berlaku" });
    const ticketRow = rows.find((row) => row.kind === "TICKET_DELIVERY");
    expect(ticketRow).toMatchObject({ status: "QUEUED", attempts: 1, lastError: "421 try later for [email]" });
    expect(ticketRow?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

    // Due again: delivered with the QR attachment.
    await db.emailOutbox.update({ where: { id: ticketRow?.id ?? "" }, data: { nextAttemptAt: new Date() } });
    await worker.runOnce();
    const ticketMail = delivered.find((message) => message.subject.startsWith("Tiket"));
    expect(ticketMail?.attachments[0]).toMatchObject({ cid: "ticket-qr", contentType: "image/png" });
    expect(ticketMail?.attachments[0]?.content.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(ticketMail?.attachments.at(-1)).toMatchObject({ cid: "event-header", contentType: "image/jpeg" });
    expect(ticketMail?.html).toContain("cid:event-header");
    expect(ticketMail?.html).toContain("cid:ticket-qr");
    // No date set on the test event: schedule rows say TBA (never an invented date).
    expect(ticketMail?.html).toContain("Jadwal acara");
    expect(ticketMail?.text).toContain("Jadwal: TBA. Venue: TBA. Technical meeting: TBA.");
    expect(ticketMail?.html).toContain("Technical meeting");
    expect((await outbox()).find((row) => row.kind === "TICKET_DELIVERY")).toMatchObject({ status: "SENT", attempts: 2, lastError: null });

    // A rejection email that is still true is escaped and sent.
    const other = await register("mail2@example.test");
    await registrations.uploadProof({ token: other.view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "c.png" });
    const otherAttempt = await attemptOf(other.view.publicRef);
    await review.reject({ attemptId: otherAttempt.id, proofId: otherAttempt.proofs[0]?.id ?? "", reason: "Nominal <script>kurang</script>", adminId });
    await worker.runOnce();
    const rejection = delivered.find((message) => message.to === "mail2@example.test" && message.subject.includes("diperbaiki"));
    expect(rejection?.html).toContain("Nominal &lt;script&gt;kurang&lt;/script&gt;");
    expect(rejection?.html).not.toContain("<script>");

    // Permanent failure after MAX_ATTEMPTS.
    const third = await register("mail3@example.test");
    const row = (await db.emailOutbox.findMany({ where: { registration: { publicRef: third.view.publicRef } } }))[0];
    await db.emailOutbox.update({ where: { id: row?.id ?? "" }, data: { attempts: MAX_ATTEMPTS - 1 } });
    failNext = 1;
    await worker.runOnce();
    expect(await db.emailOutbox.findUnique({ where: { id: row?.id ?? "" } })).toMatchObject({ status: "FAILED", attempts: MAX_ATTEMPTS });
  });

  it("guest invitations: QR email queued with the guest, resend keeps the QR, a new address rotates it", async () => {
    await db.emailOutbox.updateMany({ where: { status: { in: ["QUEUED", "PROCESSING"] } }, data: { status: "CANCELLED" } });
    const guests = new PrismaGuestRepository(db, tickets);
    const delivered: MailMessage[] = [];
    const worker = new OutboxWorker(db, { send: (m) => (delivered.push(m), Promise.resolve("smtp" as const)) }, new EmailRenderer(db, { siteUrl: "https://x.test", accessTokenFor: (k) => registrations.accessTokenFor(k), tickets }), { batchSize: 50 });

    const created = await guests.create({ name: "Tamu <b>Undangan</b>", email: "tamu@example.test", delegationInfo: "HIPMI Jaya" });
    expect(created.kind).toBe("created");
    const guestId = created.kind === "created" ? created.guest.id : "";
    const stored = await db.guest.findUniqueOrThrow({ where: { id: guestId } });
    const token = tickets.decrypt(stored.encryptedInviteToken ?? new Uint8Array());
    expect(stored.inviteTokenHash).toBe(hashTicketToken(token));
    expect(await guests.create({ name: "Tanpa Email" })).toMatchObject({ kind: "created", guest: { email: null, invite: null } });

    await worker.runOnce();
    const mail = delivered.find((m) => m.to === "tamu@example.test");
    expect(mail?.subject).toContain(stored.invitationRef);
    expect(mail?.attachments[0]).toMatchObject({ cid: "guest-qr", contentType: "image/png" });
    expect(mail?.html).toContain("Tamu &lt;b&gt;Undangan&lt;/b&gt;");
    expect((await guests.list({ q: "", status: "all", offset: 0, limit: 50 }))?.items.find((g) => g.id === guestId)?.invite?.status).toBe("SENT");

    // Resend to the same address: same QR; a second click while queued does not add another email.
    expect(await guests.invite(guestId, undefined)).toMatchObject({ kind: "queued", rotated: false });
    expect(await guests.invite(guestId, undefined)).toMatchObject({ kind: "already-queued" });
    expect((await db.guest.findUniqueOrThrow({ where: { id: guestId } })).inviteTokenHash).toBe(stored.inviteTokenHash);
    // Corrected address: pending email cancelled, NEW QR (old one stops working).
    expect(await guests.invite(guestId, "benar@example.test")).toMatchObject({ kind: "queued", rotated: true, guest: { email: "benar@example.test" } });
    const rotated = await db.guest.findUniqueOrThrow({ where: { id: guestId } });
    expect(rotated.inviteTokenHash).not.toBe(stored.inviteTokenHash);
    const rows = await db.emailOutbox.findMany({ where: { guestId }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.status)).toEqual(["SENT", "CANCELLED", "QUEUED"]);

    // Every outbox row targets exactly one recipient (DB check constraint).
    await expect(db.emailOutbox.create({ data: { kind: "GUEST_INVITATION", idempotencyKey: `orphan-${Date.now()}` } })).rejects.toThrow();
    // Deleting the guest removes its queued emails (cascade).
    await guests.remove(guestId);
    expect(await db.emailOutbox.count({ where: { guestId } })).toBe(0);
  });

  it("HTTP: participant uploads via cookie; only admins list and open proofs", async () => {
    const audit = new PrismaAuditRecorder(db);
    const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
      auth: { authService: new AuthService({ repository: new PrismaAuthRepository(db), sessionSecret: SECRET }), audit, sessionSecret: SECRET },
      registrations: { service: registrations },
      paymentReview: { service: review, storage }
    });
    const participant = request.agent(app);
    const created = await participant
      .post("/api/v1/registrations")
      .set("Origin", ORIGIN)
      .send({ categoryType: "FUN_MATCH", contactName: "Peserta HTTP", email: "http@example.test", whatsapp: "+62 812 3456 7890", delegationType: "EXTERNAL", institution: "Umum", consent: true, idempotencyKey: randomUUID() });
    expect(created.status).toBe(201);

    // Follow screenshots first: the payment proof is refused until both are uploaded.
    const early = await participant.post("/api/v1/registrations/me/payment-proof").set("Origin", ORIGIN).set("Content-Type", "image/png").send(PNG);
    expect(early.status).toBe(409);
    expect((early.body as { error: { code: string } }).error.code).toBe("FOLLOW_PROOF_REQUIRED");
    const followPdf = await participant.post("/api/v1/registrations/me/follow-proof/SKITRAW").set("Origin", ORIGIN).set("Content-Type", "image/png").send(PDF);
    expect(followPdf.status).toBe(422);
    expect((await participant.post("/api/v1/registrations/me/follow-proof/OTHER").set("Origin", ORIGIN).set("Content-Type", "image/png").send(PNG)).status).toBe(404);
    expect((await request(app).post("/api/v1/registrations/me/follow-proof/SKITRAW").set("Origin", ORIGIN).set("Content-Type", "image/png").send(PNG)).status).toBe(401);
    for (const account of ["HIPMI_PT_UNJ", "SKITRAW", "SKITRAW"]) {
      const followUpload = await participant.post(`/api/v1/registrations/me/follow-proof/${account}`).set("Origin", ORIGIN).set("Content-Type", "image/png").send(PNG);
      expect(followUpload.status).toBe(201);
    }
    const followed = (await participant.get("/api/v1/registrations/me")).body as { data: { whatsapp: string; canUploadProof: boolean; followProofs: Record<string, string | null> } };
    expect(followed.data.whatsapp).toBe("6281234567890");
    expect(followed.data.canUploadProof).toBe(true);
    expect(Object.values(followed.data.followProofs).every(Boolean)).toBe(true);
    const followRows = await db.followProof.findMany({ where: { registration: { email: "http@example.test" } } });
    expect(followRows).toHaveLength(2); // the second SKITRAW upload replaced the first

    const wrongType = await participant.post("/api/v1/registrations/me/payment-proof").set("Origin", ORIGIN).set("Content-Type", "text/plain").send("hello");
    expect(wrongType.status).toBe(422);
    const uploaded = await participant.post("/api/v1/registrations/me/payment-proof").set("Origin", ORIGIN).set("Content-Type", "image/png").set("x-file-name", "bukti.png").send(PNG);
    expect(uploaded.status).toBe(201);
    expect((uploaded.body as { data: { latestProof: { version: number } } }).data.latestProof.version).toBe(1);
    const tooBig = await participant.post("/api/v1/registrations/me/payment-proof").set("Origin", ORIGIN).set("Content-Type", "image/png").send(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]));
    expect(tooBig.status).toBe(413);
    expect((await request(app).post("/api/v1/registrations/me/payment-proof").set("Origin", ORIGIN).set("Content-Type", "image/png").send(PNG)).status).toBe(401);

    const anonymous = await request(app).get("/api/v1/admin/payments");
    expect(anonymous.status).toBe(401);
    const admin = request.agent(app);
    const login = await admin.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: adminEmail, password: adminPassword });
    const csrf = (login.body as { data: { csrfToken: string } }).data.csrfToken;
    const list = await admin.get("/api/v1/admin/payments");
    expect(list.status).toBe(200);
    const item = (list.body as { data: { items: Array<{ attemptId: string; proofs: Array<{ id: string }> }> } }).data.items[0];
    const proofId = item?.proofs[0]?.id ?? "";
    const file = await admin.get(`/api/v1/admin/payments/proofs/${proofId}/file`).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => done(null, Buffer.concat(chunks)));
    });
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toBe("image/png");
    expect(file.headers["x-content-type-options"]).toBe("nosniff");
    expect(file.headers["cache-control"]).toBe("no-store");
    expect((file.body as Buffer).equals(PNG)).toBe(true);
    expect((await participant.get(`/api/v1/admin/payments/proofs/${proofId}/file`)).status).toBe(401);

    // Follow screenshots are listed with the payment and served only to admins.
    const follows = (list.body as { data: { items: Array<{ followProofs: Array<{ id: string; account: string }>; registration: { whatsapp: string } }> } }).data.items[0];
    expect(follows?.registration.whatsapp).toBe("6281234567890");
    expect(follows?.followProofs.map((proof) => proof.account)).toEqual(["HIPMI_PT_UNJ", "SKITRAW"]);
    const followFile = await admin.get(`/api/v1/admin/payments/follow-proofs/${follows?.followProofs[0]?.id ?? ""}/file`);
    expect(followFile.status).toBe(200);
    expect(followFile.headers["content-type"]).toBe("image/png");
    expect((await participant.get(`/api/v1/admin/payments/follow-proofs/${follows?.followProofs[0]?.id ?? ""}/file`)).status).toBe(401);

    expect((await admin.post(`/api/v1/admin/payments/${item?.attemptId ?? ""}/reject`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ proofId, reason: "x" })).status).toBe(422);
    const approved = await admin.post(`/api/v1/admin/payments/${item?.attemptId ?? ""}/approve`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ proofId });
    expect(approved.status).toBe(200);
    const me = await participant.get("/api/v1/registrations/me");
    expect((me.body as { data: { status: string; ticket: { status: string } } }).data).toMatchObject({ status: "CONFIRMED", ticket: { status: "ISSUED" }, whatsappGroupUrl: null });
    // The category's WhatsApp group appears only once the payment is verified.
    const registrationRow = await db.registration.findFirstOrThrow({ where: { email: "http@example.test" }, select: { eventId: true } });
    await db.event.update({ where: { id: registrationRow.eventId }, data: { publishedContent: { whatsappGroups: { TOURNAMENT: "", FUN_MATCH: "https://chat.whatsapp.com/AbCdEfGhIjKlMn" } } } });
    expect(((await participant.get("/api/v1/registrations/me")).body as { data: { whatsappGroupUrl: string } }).data.whatsappGroupUrl).toBe("https://chat.whatsapp.com/AbCdEfGhIjKlMn");
    const ticket = await participant.get("/api/v1/registrations/me/ticket");
    expect(ticket.status).toBe(200);
    expect(ticket.headers["cache-control"]).toBe("no-store");
    expect((ticket.body as { data: { payload: string } }).data.payload).toMatch(/^HPT1\./);

    // Another device opens "Tiket saya" with number + email (any case, with or without the REG- prefix).
    const ref = (created.body as { data: { publicRef: string } }).data.publicRef;
    const device = request.agent(app);
    expect((await device.get("/api/v1/registrations/me/ticket")).status).toBe(404);
    const wrong = await device.post("/api/v1/registrations/lookup").set("Origin", ORIGIN).send({ publicRef: ref, email: "salah@example.test" });
    expect(wrong.status).toBe(401);
    expect((wrong.body as { error: { code: string } }).error.code).toBe("LOOKUP_FAILED");
    const found = await device.post("/api/v1/registrations/lookup").set("Origin", ORIGIN).send({ publicRef: ref.slice(4).toLowerCase(), email: "HTTP@Example.test" });
    expect(found.status).toBe(200);
    expect((await device.get("/api/v1/registrations/me/ticket")).status).toBe(200);
    expect((await device.post("/api/v1/registrations/lookup").set("Origin", ORIGIN).send({ publicRef: "123", email: "x@example.test" })).status).toBe(422);
    // Guessing emails for one number is cut off after 5 failures.
    for (let i = 0; i < 4; i += 1) await request(app).post("/api/v1/registrations/lookup").set("Origin", ORIGIN).send({ publicRef: ref, email: `tebak${i}@example.test` });
    expect((await request(app).post("/api/v1/registrations/lookup").set("Origin", ORIGIN).send({ publicRef: ref, email: "http@example.test" })).status).toBe(429);
  });
});
