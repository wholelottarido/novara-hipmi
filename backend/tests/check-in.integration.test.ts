import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { access, mkdtemp, rm } from "node:fs/promises";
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
import { CheckInService, parseCheckInCode } from "../src/modules/check-in/check-in.js";
import { PrismaGuestRepository } from "../src/modules/guests/guests.js";
import { ParticipantService } from "../src/modules/participants/participants.js";
import { PaymentReviewService } from "../src/modules/payments/payment-review.js";
import { RegistrationService } from "../src/modules/registrations/registrations.js";
import { guestPayload, TicketCrypto } from "../src/modules/tickets/ticket-crypto.js";
import { TicketAdminService } from "../src/modules/tickets/ticket-admin.js";
import { DashboardService } from "../src/modules/dashboard/dashboard.js";
import { PrismaEventSettingsRepository, slotHoldingWhere } from "../src/modules/event-settings/event-settings.js";
import { ReportService } from "../src/modules/reports/reports.js";

const url = process.env.TEST_DATABASE_URL;
const SECRET = "integration-test-secret-longer-than-32-characters";
const ORIGIN = "http://localhost:3001";
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const BANK = { bankName: "Bank Uji", accountNumber: "1234567890", accountHolder: "Panitia Uji", notes: "" };

describe("check-in code parsing", () => {
  it("separates participant/guest QR, registration numbers and invitation codes", () => {
    const token = "a".repeat(43);
    expect(parseCheckInCode(`HPT1.${token}`).kind).toBe("participant-token");
    expect(parseCheckInCode(` hpg1.${token} `).kind).toBe("guest-token");
    expect(parseCheckInCode("HPT1.short").kind).toBe("invalid");
    expect(parseCheckInCode("reg-ab12 cd34")).toEqual({ kind: "participant-ref", publicRef: "REG-AB12CD34" });
    expect(parseCheckInCode("tamu-x7k2")).toEqual({ kind: "guest-ref", invitationRef: "TAMU-X7K2" });
    expect(parseCheckInCode("<script>").kind).toBe("invalid");
  });
});

describe.skipIf(!url)("scanner check-in and participant admin (test database)", () => {
  let db: Database;
  let dir = "";
  let registrations: RegistrationService;
  let review: PaymentReviewService;
  let tickets: TicketCrypto;
  let guests: PrismaGuestRepository;
  let checkIn: CheckInService;
  let participants: ParticipantService;
  let ticketAdmin: TicketAdminService;
  let eventId = "";
  const ids: string[] = [];
  const stamp = Date.now();
  const adminEmail = `it-door-admin-${stamp}@example.test`;
  const scannerEmail = `it-door-scanner-${stamp}@example.test`;
  const password = "integration-door-password";

  const register = async (email: string, categoryType: "FUN_MATCH" | "TOURNAMENT" = "FUN_MATCH") => {
    const result = await registrations.create(
      registrationCreateRequestSchema.parse(
        categoryType === "FUN_MATCH"
          ? { categoryType, contactName: "Peserta Pintu", email, whatsapp: "081234567890", delegationType: "EXTERNAL", institution: "Umum", consent: true, idempotencyKey: randomUUID() }
          : {
              categoryType,
              teamName: "Tim Pintu",
              contactName: "Kapten Pintu",
              members: ["Kapten Pintu", "Anggota Dua"],
              email,
              whatsapp: "081234567890",
              delegationType: "HIPMI_PT",
              institution: "UNJ",
              consent: true,
              idempotencyKey: randomUUID()
            }
      )
    );
    for (const account of ["HIPMI_PT_UNJ", "SKITRAW"] as const) {
      await registrations.uploadFollowProof({ token: result.view.accessToken, account, bytes: PNG, declaredType: "image/png" });
    }
    return result;
  };

  const idOf = async (publicRef: string) => (await db.registration.findUniqueOrThrow({ where: { publicRef }, select: { id: true } })).id;

  /** Register, upload proof and approve; returns the ticket QR payload. */
  const paid = async (email: string) => {
    const { view } = await register(email);
    await registrations.uploadProof({ token: view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "b.png" });
    const attempt = await db.paymentAttempt.findFirstOrThrow({ where: { registration: { publicRef: view.publicRef } }, include: { proofs: true } });
    await review.approve({ attemptId: attempt.id, proofId: attempt.proofs[0]?.id ?? "", bankReference: `M-${randomUUID().slice(0, 8)}`, adminId: ids[0] ?? "" });
    const ticket = await registrations.ticketByToken(view.accessToken);
    return { view, attempt, payload: ticket?.payload ?? "" };
  };

  beforeAll(async () => {
    const target = assertDatabaseTarget(url, "test");
    if (!target.disposable) throw new Error("Integration test ditolak: database test harus disposable.");
    db = createPrismaClient(url as string);
    dir = await mkdtemp(path.join(tmpdir(), "hipmi-door-"));
    tickets = TicketCrypto.forTests(randomBytes(32));
    registrations = new RegistrationService({ db, secret: SECRET, holdHours: 24, storage: new PrivateStorage(dir), tickets });
    review = new PaymentReviewService(db, { holdHours: 24, tickets });
    guests = new PrismaGuestRepository(db, tickets);
    checkIn = new CheckInService(db, guests);
    participants = new ParticipantService(db, { storage: new PrivateStorage(dir) });
    ticketAdmin = new TicketAdminService(db, tickets);
    const hash = await hashPassword(password);
    ids.push((await db.adminUser.create({ data: { email: adminEmail, passwordHash: hash, role: "ADMIN" } })).id);
    ids.push((await db.adminUser.create({ data: { email: scannerEmail, passwordHash: hash, role: "SCANNER" } })).id);
  });

  beforeEach(async () => {
    eventId = (
      await db.event.create({
        data: {
          slug: `it-door-${Date.now()}`,
          title: "Integration door",
          status: "PUBLISHED",
          paymentSettings: { create: { activeMode: "MANUAL", manualBankConfig: BANK } },
          categories: {
            create: [
              { type: "FUN_MATCH", title: "Fun Match", priceIdr: 150000, quota: 10, active: true },
              { type: "TOURNAMENT", title: "Mini Tournament", priceIdr: 350000, quota: 4, teamSize: 2, active: true }
            ]
          }
        }
      })
    ).id;
  });

  afterEach(async () => {
    await db.attendance.deleteMany({ where: { ticket: { registration: { eventId } } } });
    await db.guestAttendance.deleteMany({ where: { guest: { eventId } } });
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
    await db.auditLog.deleteMany({ where: { actorId: { in: ids } } });
    await db.adminSession.deleteMany({ where: { adminId: { in: ids } } });
    await db.adminUser.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
    await rm(dir, { recursive: true, force: true });
  });

  it("valid QR checks in exactly once, even with concurrent scans; the loser sees when and by whom", async () => {
    const { payload, view } = await paid("door-a@example.test");
    const scan = await checkIn.resolve(payload);
    expect(scan.view).toMatchObject({ verdict: "READY", method: "qr", requiresIdentityNote: false, subject: { kind: "participant", ref: view.publicRef } });
    // The QR resolves to the person without carrying personal data itself.
    expect(payload).not.toContain("door-a");

    const results = await Promise.all([1, 2, 3, 4].map(() => checkIn.confirm({ code: payload, identityNote: undefined, adminId: ids[1] ?? "" })));
    expect(results.filter((result) => result.kind === "checked-in")).toHaveLength(1);
    expect(results.filter((result) => result.kind === "rejected").map((result) => result.resolved.view.verdict)).toEqual(["ALREADY_CHECKED_IN", "ALREADY_CHECKED_IN", "ALREADY_CHECKED_IN"]);
    expect(await db.attendance.count({ where: { ticket: { registration: { eventId } } } })).toBe(1);
    expect((await checkIn.resolve(payload)).view.checkIn).toMatchObject({ by: scannerEmail });
    // Paid-and-attended cannot be silently revoked.
    const attempt = await db.paymentAttempt.findFirstOrThrow({ where: { registration: { publicRef: view.publicRef } } });
    await expect(review.revokeApproval({ attemptId: attempt.id, reason: "Coba batal", adminId: ids[0] ?? "" })).rejects.toBeTruthy();
  });

  it("rejects revoked, unpaid, unknown and foreign codes; typed numbers need an identity note", async () => {
    const first = await paid("door-b@example.test");
    await review.revokeApproval({ attemptId: first.attempt.id, reason: "Salah setujui", adminId: ids[0] ?? "" });
    expect((await checkIn.resolve(first.payload)).view.verdict).toBe("TICKET_REVOKED");
    expect((await checkIn.confirm({ code: first.payload, identityNote: "KTP", adminId: ids[0] ?? "" })).kind).toBe("rejected");

    const unpaid = await register("door-c@example.test");
    expect((await checkIn.resolve(unpaid.view.publicRef)).view).toMatchObject({ verdict: "NOT_PAID", method: "manual" });
    expect((await checkIn.resolve(`HPT1.${"b".repeat(43)}`)).view).toMatchObject({ verdict: "NOT_FOUND", subject: null });
    expect((await checkIn.resolve("REG-ZZZZZZZZ")).view.verdict).toBe("NOT_FOUND");

    const team = await paid("door-d@example.test");
    const manual = await checkIn.resolve(team.view.publicRef.toLowerCase());
    expect(manual.view).toMatchObject({ verdict: "READY", method: "manual", requiresIdentityNote: true });
    expect((await checkIn.confirm({ code: team.view.publicRef, identityNote: undefined, adminId: ids[0] ?? "" })).kind).toBe("identity-required");
    expect((await checkIn.confirm({ code: team.view.publicRef, identityNote: "KTP dicocokkan", adminId: ids[0] ?? "" })).kind).toBe("checked-in");
    // The QR of the same registration now reports the earlier check-in.
    expect((await checkIn.resolve(team.payload)).view.verdict).toBe("ALREADY_CHECKED_IN");
    expect(await db.attendance.count({ where: { ticket: { registration: { eventId } } } })).toBe(1);
  });

  it("guest QR and invitation code find the guest; check-in always needs the identity note", async () => {
    const created = await guests.create({ name: "Tamu Pintu", email: "tamu-pintu@example.test" });
    if (created.kind !== "created") throw new Error("guest not created");
    const stored = await db.guest.findUniqueOrThrow({ where: { id: created.guest.id } });
    const payload = guestPayload(tickets.decrypt(stored.encryptedInviteToken ?? new Uint8Array()));
    expect((await checkIn.resolve(payload)).view).toMatchObject({ verdict: "READY", method: "qr", requiresIdentityNote: true, subject: { kind: "guest", name: "Tamu Pintu" } });
    expect((await checkIn.confirm({ code: payload, identityNote: undefined, adminId: ids[1] ?? "" })).kind).toBe("identity-required");
    const done = await checkIn.confirm({ code: payload, identityNote: "KTP dicocokkan", adminId: ids[1] ?? "" });
    expect(done.kind).toBe("checked-in");
    const again = await checkIn.confirm({ code: created.guest.invitationRef.toLowerCase(), identityNote: "KTP", adminId: ids[0] ?? "" });
    expect(again).toMatchObject({ kind: "rejected", resolved: { view: { verdict: "ALREADY_CHECKED_IN", checkIn: { identityNote: "KTP dicocokkan", by: scannerEmail } } } });
  });

  it("undo check-in: organizer any time, scanner only its own within 5 minutes, never after a benefit; guests too", async () => {
    const adminId = ids[0] ?? "";
    const scannerId = ids[1] ?? "";
    const later = new CheckInService(db, guests, { now: () => new Date(Date.now() + 6 * 60_000) });
    const attendances = () => db.attendance.count({ where: { ticket: { registration: { eventId } } } });

    const a = await paid("u-a@example.test");
    expect((await checkIn.undo({ code: a.payload, adminId, role: "ADMIN" })).kind).toBe("not-checked-in");
    expect((await checkIn.undo({ code: "REG-ZZZZZZZZ", adminId, role: "ADMIN" })).kind).toBe("not-found");
    await checkIn.confirm({ code: a.payload, identityNote: undefined, adminId: scannerId });
    const aId = await idOf(a.view.publicRef);
    expect((await participants.detail(aId))?.actions).toMatchObject({ canCancel: false, canUndoCheckIn: true });
    // Past the window the scanner is refused, even for its own check-in.
    expect((await later.undo({ code: a.payload, adminId: scannerId, role: "SCANNER" })).kind).toBe("not-allowed");
    const undone = await checkIn.undo({ code: a.view.publicRef, adminId: scannerId, role: "SCANNER" });
    expect(undone).toMatchObject({ kind: "undone", resolved: { view: { verdict: "READY", checkIn: null } } });
    if (undone.kind === "undone") expect(undone.previous.checkedInById).toBe(scannerId);
    expect(await attendances()).toBe(0);
    // After the undo the participant can be scanned again, and cancelling the registration is possible.
    expect((await participants.detail(aId))?.actions).toMatchObject({ canCancel: true, canUndoCheckIn: false });
    expect((await checkIn.confirm({ code: a.payload, identityNote: undefined, adminId: scannerId })).kind).toBe("checked-in");

    // Someone else's check-in: the scanner may not undo it, an organizer may (any time).
    const b = await paid("u-b@example.test");
    await checkIn.confirm({ code: b.payload, identityNote: undefined, adminId });
    expect((await checkIn.undo({ code: b.payload, adminId: scannerId, role: "SCANNER" })).kind).toBe("not-allowed");
    expect((await later.undo({ code: b.payload, adminId, role: "ADMIN" })).kind).toBe("undone");

    // Two organizers undoing at once: exactly one wins.
    const both = await Promise.all([checkIn.undo({ code: a.payload, adminId, role: "ADMIN" }), checkIn.undo({ code: a.payload, adminId, role: "DEVELOPER" })]);
    expect(both.map((result) => result.kind).sort()).toEqual(["not-checked-in", "undone"]);
    expect(await attendances()).toBe(0);

    // A benefit already taken blocks the undo.
    const c = await paid("u-c@example.test");
    await checkIn.confirm({ code: c.payload, identityNote: undefined, adminId });
    const cId = await idOf(c.view.publicRef);
    await db.benefitRedemption.create({ data: { subjectType: "REGISTRATION", registrationId: cId, benefitKey: "jersey", quantity: 1, redeemedById: adminId } });
    try {
      expect((await checkIn.undo({ code: c.payload, adminId, role: "ADMIN" })).kind).toBe("benefit-taken");
      expect(await attendances()).toBe(1);
      expect((await participants.detail(cId))?.actions).toMatchObject({ canUndoCheckIn: false, undoCheckInBlockedReason: expect.stringContaining("Benefit") as unknown });
    } finally {
      await db.benefitRedemption.deleteMany({ where: { registrationId: cId } });
    }

    // Guests follow the same rule, found by invitation code.
    const guest = await guests.create({ name: "Tamu Undo" });
    if (guest.kind !== "created") throw new Error("guest");
    await guests.checkIn({ guestId: guest.guest.id, adminId: scannerId, identityNote: "KTP" });
    expect((await checkIn.undo({ code: guest.guest.invitationRef, adminId: scannerId, role: "SCANNER" })).kind).toBe("undone");
    expect((await checkIn.resolve(guest.guest.invitationRef)).view).toMatchObject({ verdict: "READY", checkIn: null });
    expect(await db.guestAttendance.count({ where: { guestId: guest.guest.id } })).toBe(0);
  });

  it("HTTP undo: reason required, scanner limited to its own check-in, audited with the original time and staff", async () => {
    const audit = new PrismaAuditRecorder(db);
    const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
      auth: { authService: new AuthService({ repository: new PrismaAuthRepository(db), sessionSecret: SECRET }), audit, sessionSecret: SECRET },
      checkIn
    });
    const mine = await paid("u-http-a@example.test");
    const theirs = await paid("u-http-b@example.test");
    await checkIn.confirm({ code: mine.payload, identityNote: undefined, adminId: ids[1] ?? "" });
    await checkIn.confirm({ code: theirs.payload, identityNote: undefined, adminId: ids[0] ?? "" });

    expect((await request(app).post("/api/v1/admin/check-in/undo").set("Origin", ORIGIN).send({ code: mine.payload, reason: "Salah scan" })).status).toBe(401);
    const scanner = request.agent(app);
    const login = await scanner.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: scannerEmail, password });
    const csrf = (login.body as { data: { csrfToken: string } }).data.csrfToken;
    const post = (body: object) => scanner.post("/api/v1/admin/check-in/undo").set("Origin", ORIGIN).set("x-csrf-token", csrf).send(body);

    expect((await post({ code: mine.payload })).status).toBe(422);
    const ok = await post({ code: mine.payload, reason: "Salah scan" });
    expect(ok.status).toBe(200);
    expect(ok.headers["cache-control"]).toBe("no-store");
    expect((ok.body as { data: { verdict: string } }).data.verdict).toBe("READY");
    const again = await post({ code: mine.payload, reason: "Salah scan" });
    expect([again.status, (again.body as { error: { code: string } }).error.code]).toEqual([409, "NOT_CHECKED_IN"]);
    const forbidden = await post({ code: theirs.payload, reason: "Salah scan" });
    expect([forbidden.status, (forbidden.body as { error: { code: string } }).error.code]).toEqual([403, "UNDO_NOT_ALLOWED"]);
    expect((await post({ code: "REG-ZZZZZZZZ", reason: "Salah scan" })).status).toBe(404);

    const entry = await db.auditLog.findFirstOrThrow({ where: { actorId: ids[1] ?? "", eventType: "CHECK_IN_UNDONE", entityId: await idOf(mine.view.publicRef) } });
    expect(entry.reason).toBe("Salah scan");
    expect(entry.oldValues).toMatchObject({ checkedInById: ids[1] });
  });

  it("participants: stages, filters, stats, detail and ticket resend", async () => {
    const waiting = await register("p-wait@example.test");
    const review1 = await register("p-review@example.test", "TOURNAMENT");
    await registrations.uploadProof({ token: review1.view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "r.png" });
    const confirmed = await paid("p-paid@example.test");
    const expired = await register("p-old@example.test");
    await db.registration.update({ where: { publicRef: expired.view.publicRef }, data: { reservationExpiresAt: new Date(Date.now() - 60_000) } });
    await checkIn.confirm({ code: confirmed.payload, identityNote: undefined, adminId: ids[0] ?? "" });

    const all = await participants.list({ q: "", status: "all", category: "all", offset: 0, limit: 25 });
    const stageOf = (ref: string) => all?.items.find((item) => item.publicRef === ref)?.stage;
    expect(stageOf(waiting.view.publicRef)).toBe("AWAITING_PAYMENT");
    expect(stageOf(review1.view.publicRef)).toBe("AWAITING_REVIEW");
    expect(stageOf(confirmed.view.publicRef)).toBe("CHECKED_IN");
    expect(stageOf(expired.view.publicRef)).toBe("EXPIRED");
    expect(all?.stats).toMatchObject({ total: 4, awaitingPayment: 1, awaitingReview: 1, confirmed: 1, checkedIn: 1 });
    expect(all?.stats.categories).toEqual([
      { type: "TOURNAMENT", title: "Mini Tournament", quota: 4, confirmed: 0, held: 1 },
      // The waiting registration has no proof yet, so it holds no slot (OWN-1209-1).
      { type: "FUN_MATCH", title: "Fun Match", quota: 10, confirmed: 1, held: 0 }
    ]);

    for (const [status, ref] of [
      ["awaiting-payment", waiting.view.publicRef],
      ["awaiting-review", review1.view.publicRef],
      ["checked-in", confirmed.view.publicRef],
      ["expired", expired.view.publicRef]
    ] as const) {
      const view = await participants.list({ q: "", status, category: "all", offset: 0, limit: 25 });
      expect(view?.items.map((item) => item.publicRef)).toEqual([ref]);
    }
    expect((await participants.list({ q: "anggota dua", status: "all", category: "all", offset: 0, limit: 25 }))?.items.map((item) => item.publicRef)).toEqual([review1.view.publicRef]);
    expect((await participants.list({ q: "", status: "all", category: "TOURNAMENT", offset: 0, limit: 25 }))?.matched).toBe(1);

    const detail = await participants.detail(await idOf(confirmed.view.publicRef));
    expect(detail).toMatchObject({ stage: "CHECKED_IN", ticket: { status: "ISSUED" }, checkIn: { by: adminEmail }, payments: [{ status: "PAID", proofs: [{ status: "APPROVED" }] }] });
    expect(detail?.emails.map((email) => email.kind).sort()).toEqual(["REGISTRATION_CONFIRMATION", "TICKET_DELIVERY"]);

    // The first delivery is still queued (no worker here), so a resend is not stacked on top of it.
    expect(await participants.resendTicket(await idOf(confirmed.view.publicRef))).toEqual({ kind: "already-queued" });
    await db.emailOutbox.updateMany({ where: { registration: { publicRef: confirmed.view.publicRef } }, data: { status: "SENT", sentAt: new Date() } });
    expect(await participants.resendTicket(await idOf(confirmed.view.publicRef))).toEqual({ kind: "queued" });
    expect(await participants.resendTicket(await idOf(waiting.view.publicRef))).toEqual({ kind: "no-ticket" });
  });

  it("participants: cancel frees the slot and revokes the ticket; delete only for never-paid registrations", async () => {
    const held = () => db.registration.count({ where: { eventId, ...slotHoldingWhere() } });
    const adminId = ids[0] ?? "";

    // Paid participant: cancel keeps the data, revokes the QR, frees the slot and flags a refund.
    const paidOne = await paid("cancel-paid@example.test");
    const paidId = await idOf(paidOne.view.publicRef);
    expect(await held()).toBe(1);
    const paidDetail = await participants.detail(paidId);
    expect(paidDetail?.actions).toMatchObject({ canCancel: true, canDelete: false });
    expect((await participants.remove({ id: paidId, reason: "Coba hapus", adminId })).kind).toBe("blocked");
    const cancelled = await participants.cancel({ id: paidId, reason: "Peserta mengundurkan diri", adminId });
    expect(cancelled).toMatchObject({ kind: "cancelled", wasPaid: true });
    expect(await held()).toBe(0);
    expect((await checkIn.resolve(paidOne.payload)).view.verdict).not.toBe("READY");
    const afterCancel = await participants.detail(paidId);
    expect(afterCancel).toMatchObject({ stage: "CANCELLED", ticket: { status: "REVOKED" }, cancellation: { by: adminEmail, reason: "Peserta mengundurkan diri" } });
    expect(afterCancel?.actions).toMatchObject({ canCancel: false, canDelete: false });
    expect((await participants.cancel({ id: paidId, reason: "Lagi", adminId })).kind).toBe("blocked");
    expect(await db.paymentAttempt.count({ where: { registrationId: paidId, status: "PAID" } })).toBe(1);
    const audit = await db.auditLog.findFirstOrThrow({ where: { entityId: paidId, eventType: "PARTICIPANT_CANCELLED" } });
    expect(audit.newValues).toMatchObject({ ticketRevoked: true, refundToHandle: true });

    // Checked-in participant cannot be cancelled.
    const attended = await paid("cancel-attended@example.test");
    expect((await checkIn.confirm({ code: attended.payload, identityNote: undefined, adminId })).kind).toBe("checked-in");
    const attendedResult = await participants.cancel({ id: await idOf(attended.view.publicRef), reason: "Coba batal", adminId });
    expect(attendedResult).toMatchObject({ kind: "blocked", code: "ALREADY_CHECKED_IN" });

    // Unpaid participant with a pending proof: delete removes rows and private files, audit keeps no personal data.
    const unpaid = await register("delete-unpaid@example.test");
    await registrations.uploadProof({ token: unpaid.view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "c.png" });
    const unpaidId = await idOf(unpaid.view.publicRef);
    const keys = [
      ...(await db.paymentProof.findMany({ where: { paymentAttempt: { registrationId: unpaidId } }, select: { privateStorageKey: true } })),
      ...(await db.followProof.findMany({ where: { registrationId: unpaidId }, select: { privateStorageKey: true } }))
    ].map((row) => path.join(dir, row.privateStorageKey));
    expect(keys).toHaveLength(3);
    await Promise.all(keys.map((file) => access(file)));
    expect((await participants.detail(unpaidId))?.actions).toMatchObject({ canCancel: true, canDelete: true });
    expect(await participants.remove({ id: unpaidId, reason: "Data uji ganda", adminId })).toEqual({ kind: "deleted", publicRef: unpaid.view.publicRef });
    expect(await db.registration.count({ where: { id: unpaidId } })).toBe(0);
    expect(await db.emailOutbox.count({ where: { registrationId: unpaidId } })).toBe(0);
    for (const file of keys) await expect(access(file)).rejects.toBeTruthy();
    const deletedAudit = await db.auditLog.findFirstOrThrow({ where: { entityId: unpaidId, eventType: "PARTICIPANT_DELETED" } });
    expect(JSON.stringify(deletedAudit.oldValues)).not.toContain("delete-unpaid");
    expect(JSON.stringify(deletedAudit.oldValues)).not.toContain("Peserta Pintu");
    expect(deletedAudit.oldValues).toMatchObject({ publicRef: unpaid.view.publicRef, files: 3 });
    expect((await participants.remove({ id: unpaidId, reason: "Lagi lagi", adminId })).kind).toBe("not-found");
  });

  it("HTTP: cancel/delete need an organizer session, CSRF and a reason", async () => {
    const audit = new PrismaAuditRecorder(db);
    const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
      auth: { authService: new AuthService({ repository: new PrismaAuthRepository(db), sessionSecret: SECRET }), audit, sessionSecret: SECRET },
      participants
    });
    const pending = await register("http-cancel@example.test");
    const id = await idOf(pending.view.publicRef);
    expect((await request(app).post(`/api/v1/admin/participants/${id}/cancel`).set("Origin", ORIGIN).send({ reason: "Tanpa sesi" })).status).toBe(401);

    const scanner = request.agent(app);
    const scannerCsrf = ((await scanner.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: scannerEmail, password })).body as { data: { csrfToken: string } }).data.csrfToken;
    expect((await scanner.post(`/api/v1/admin/participants/${id}/delete`).set("Origin", ORIGIN).set("x-csrf-token", scannerCsrf).send({ reason: "Bukan haknya" })).status).toBe(403);

    const admin = request.agent(app);
    const csrf = ((await admin.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: adminEmail, password })).body as { data: { csrfToken: string } }).data.csrfToken;
    expect((await admin.post(`/api/v1/admin/participants/${id}/cancel`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ reason: "" })).status).toBe(422);
    const cancel = await admin.post(`/api/v1/admin/participants/${id}/cancel`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ reason: "Pendaftaran ganda" });
    expect(cancel.status).toBe(200);
    expect(cancel.headers["cache-control"]).toBe("no-store");
    const again = await admin.post(`/api/v1/admin/participants/${id}/cancel`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ reason: "Pendaftaran ganda" });
    expect(again.status).toBe(409);
    expect((again.body as { error: { code: string } }).error.code).toBe("ALREADY_CANCELLED");
    const removed = await admin.post(`/api/v1/admin/participants/${id}/delete`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ reason: "Data ganda dihapus" });
    expect(removed.status).toBe(200);
    expect((await admin.post(`/api/v1/admin/participants/${randomUUID()}/delete`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ reason: "Tidak ada" })).status).toBe(404);
  });

  it("reports: stages, verified revenue, refunds, attendance, benefits and guests agree; CSV is organizer-only and audited", async () => {
    const reports = new ReportService(db);
    const adminId = ids[0] ?? "";
    const attended = await paid("r-hadir@example.test");
    await checkIn.confirm({ code: attended.payload, identityNote: undefined, adminId });
    const refund = await paid("r-refund@example.test");
    await participants.cancel({ id: await idOf(refund.view.publicRef), reason: "Mengundurkan diri", adminId });
    const review1 = await register("r-review@example.test", "TOURNAMENT");
    await registrations.uploadProof({ token: review1.view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "r.png" });
    await register("r-wait@example.test");
    const guest = await guests.create({ name: "=Tamu Laporan" });
    if (guest.kind !== "created") throw new Error("guest");
    await guests.checkIn({ guestId: guest.guest.id, adminId, identityNote: "KTP" });
    const fun = await db.category.findFirstOrThrow({ where: { eventId, type: "FUN_MATCH" } });
    await db.categoryBenefit.create({ data: { categoryId: fun.id, benefitKey: "jersey", label: "Jersey Eksklusif", quantity: 1 } });
    const attendedId = await idOf(attended.view.publicRef);
    await db.benefitRedemption.create({ data: { subjectType: "REGISTRATION", registrationId: attendedId, benefitKey: "jersey", quantity: 1, redeemedById: adminId } });
    await db.benefitRedemption.create({ data: { subjectType: "GUEST", guestId: guest.guest.id, benefitKey: "jersey", quantity: 1, redeemedById: adminId } });

    try {
      const view = await reports.read();
      expect(view?.categories.map((row) => [row.type, row.registered, row.awaitingPayment, row.awaitingReview, row.confirmed, row.checkedIn, row.cancelled])).toEqual([
        ["TOURNAMENT", 1, 0, 1, 0, 0, 0],
        ["FUN_MATCH", 3, 1, 0, 1, 1, 1]
      ]);
      expect(view?.finance).toMatchObject({ verifiedIdr: 300000, verifiedCount: 2, pendingIdr: 350000, pendingCount: 1, refundIdr: 150000, refundCount: 1, netIdr: 150000 });
      expect(view?.finance.byCategory).toEqual([
        { type: "TOURNAMENT", title: "Mini Tournament", count: 0, amountIdr: 0 },
        { type: "FUN_MATCH", title: "Fun Match", count: 2, amountIdr: 300000 }
      ]);
      const row = view?.participants.find((item) => item.publicRef === attended.view.publicRef);
      expect(row).toMatchObject({ stage: "CHECKED_IN", checkInBy: adminEmail, verifiedBy: adminEmail, refundToHandle: false });
      expect(view?.participants.find((item) => item.publicRef === refund.view.publicRef)).toMatchObject({ stage: "CANCELLED", refundToHandle: true });
      expect(view?.benefits.summary).toEqual([{ benefit: "Jersey Eksklusif", participants: 1, guests: 1, quantity: 2 }]);
      expect(view?.guests).toMatchObject({ total: 1, checkedIn: 1 });

      const finance = await reports.csv("finance");
      expect(finance?.split("\r\n")[0]).toContain("No. registrasi;Kategori");
      expect(finance).toContain(refund.view.publicRef);
      expect(finance).not.toContain("r-hadir@example.test"); // the finance sheet carries no participant emails
      expect(finance).toContain("Lunas (terverifikasi)");
      const guestCsv = await reports.csv("guests");
      expect(guestCsv).toContain("'=Tamu Laporan");

      const audit = new PrismaAuditRecorder(db);
      const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
        auth: { authService: new AuthService({ repository: new PrismaAuthRepository(db), sessionSecret: SECRET }), audit, sessionSecret: SECRET },
        reports
      });
      expect((await request(app).get("/api/v1/admin/reports")).status).toBe(401);
      const scanner = request.agent(app);
      await scanner.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: scannerEmail, password });
      expect((await scanner.get("/api/v1/admin/reports/finance.csv")).status).toBe(403);
      const admin = request.agent(app);
      await admin.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: adminEmail, password });
      const json = await admin.get("/api/v1/admin/reports");
      expect(json.status).toBe(200);
      expect(json.headers["cache-control"]).toBe("no-store");
      const csv = await admin.get("/api/v1/admin/reports/participants.csv");
      expect(csv.status).toBe(200);
      expect(csv.headers["content-type"]).toContain("text/csv");
      expect(csv.headers["content-disposition"]).toMatch(/attachment; filename="laporan-participants-\d{4}-\d{2}-\d{2}\.csv"/);
      expect((await admin.get("/api/v1/admin/reports/rahasia.csv")).status).toBe(422);
      expect(await db.auditLog.count({ where: { actorId: adminId, eventType: "REPORT_EXPORTED", entityId: "participants" } })).toBeGreaterThanOrEqual(1);
    } finally {
      await db.benefitRedemption.deleteMany({ where: { OR: [{ registrationId: attendedId }, { guestId: guest.guest.id }] } });
    }
  });

  it("HTTP: scanner role scans and confirms but cannot open participant data; admin can", async () => {
    const audit = new PrismaAuditRecorder(db);
    const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
      auth: { authService: new AuthService({ repository: new PrismaAuthRepository(db), sessionSecret: SECRET }), audit, sessionSecret: SECRET },
      checkIn,
      participants
    });
    const { payload, view } = await paid("door-http@example.test");

    expect((await request(app).post("/api/v1/admin/check-in/scan").set("Origin", ORIGIN).send({ code: payload })).status).toBe(401);
    const scanner = request.agent(app);
    const login = await scanner.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: scannerEmail, password });
    const csrf = (login.body as { data: { csrfToken: string } }).data.csrfToken;

    const scan = await scanner.post("/api/v1/admin/check-in/scan").set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ code: payload });
    expect(scan.status).toBe(200);
    expect(scan.headers["cache-control"]).toBe("no-store");
    expect((scan.body as { data: { verdict: string } }).data.verdict).toBe("READY");
    const confirm = await scanner.post("/api/v1/admin/check-in/confirm").set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ code: payload });
    expect(confirm.status).toBe(201);
    const duplicate = await scanner.post("/api/v1/admin/check-in/confirm").set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ code: payload });
    expect(duplicate.status).toBe(409);
    expect((duplicate.body as { error: { code: string }; data: { checkIn: { by: string } } }).error.code).toBe("ALREADY_CHECKED_IN");
    expect((duplicate.body as { data: { checkIn: { by: string } } }).data.checkIn.by).toBe(scannerEmail);
    const unknown = await scanner.post("/api/v1/admin/check-in/confirm").set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ code: "REG-ZZZZZZZZ", identityNote: "KTP" });
    expect(unknown.status).toBe(404);

    const registrationId = await idOf(view.publicRef);
    expect(await db.auditLog.count({ where: { actorId: ids[1] ?? "", entityId: registrationId, eventType: { in: ["CHECK_IN_SCANNED", "PARTICIPANT_CHECKED_IN", "CHECK_IN_DUPLICATE"] } } })).toBe(3);
    expect((await scanner.get("/api/v1/admin/participants")).status).toBe(403);

    const admin = request.agent(app);
    const adminLogin = await admin.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: adminEmail, password });
    const adminCsrf = (adminLogin.body as { data: { csrfToken: string } }).data.csrfToken;
    const list = await admin.get("/api/v1/admin/participants?status=checked-in");
    expect(list.status).toBe(200);
    expect((list.body as { data: { items: Array<{ publicRef: string }> } }).data.items.map((item) => item.publicRef)).toEqual([view.publicRef]);
    expect((await admin.get(`/api/v1/admin/participants/${registrationId}`)).status).toBe(200);
    expect((await admin.get(`/api/v1/admin/participants/${randomUUID()}`)).status).toBe(404);
    expect((await admin.get("/api/v1/admin/participants?status=nonsense")).status).toBe(422);
    const resend = await admin.post(`/api/v1/admin/participants/${registrationId}/resend-ticket`).set("Origin", ORIGIN).set("x-csrf-token", adminCsrf).send({});
    expect([200, 202]).toContain(resend.status);
  });

  it("tickets: delivery state and stats, reissue replaces the QR atomically, guarded by check-in and revoke", async () => {
    const a = await paid("t-a@example.test");
    const b = await paid("t-b@example.test");
    const c = await paid("t-c@example.test");
    const ticketMail = (ref: string) => ({ registration: { publicRef: ref }, kind: { in: ["TICKET_DELIVERY" as const, "TICKET_RESEND" as const] } });
    await db.emailOutbox.updateMany({ where: ticketMail(a.view.publicRef), data: { status: "SENT", sentAt: new Date(), attempts: 1 } });
    await db.emailOutbox.updateMany({ where: ticketMail(b.view.publicRef), data: { status: "SENT", sentAt: new Date(), attempts: 1, lastError: "Pratinjau lokal (tidak terkirim)" } });
    await db.emailOutbox.updateMany({ where: ticketMail(c.view.publicRef), data: { status: "FAILED", attempts: 6, lastError: "SMTP 550" } });

    const all = await ticketAdmin.list({ q: "", status: "all", offset: 0, limit: 25 });
    expect(all?.stats).toEqual({ issued: 3, delivered: 1, undelivered: 2, failed: 1, checkedIn: 0, revoked: 0 });
    const stateOf = (ref: string) => all?.items.find((item) => item.publicRef === ref)?.delivery;
    expect(stateOf(a.view.publicRef)).toMatchObject({ state: "SENT", lastError: null });
    expect(stateOf(b.view.publicRef)).toMatchObject({ state: "PREVIEW" });
    expect(stateOf(c.view.publicRef)).toMatchObject({ state: "FAILED", attempts: 6, lastError: "SMTP 550" });
    expect((await ticketAdmin.list({ q: "", status: "undelivered", offset: 0, limit: 25 }))?.items.map((item) => item.publicRef).sort()).toEqual([b.view.publicRef, c.view.publicRef].sort());
    expect((await ticketAdmin.list({ q: "t-c@", status: "all", offset: 0, limit: 25 }))?.matched).toBe(1);

    // Reissue: old QR stops working at once, a new delivery is queued, waiting ticket mail is cancelled.
    const idA = await idOf(a.view.publicRef);
    await db.emailOutbox.create({ data: { registrationId: idA, kind: "TICKET_RESEND", idempotencyKey: `it-wait-${randomUUID()}` } });
    expect(await ticketAdmin.reissue(idA)).toEqual({ kind: "reissued", publicRef: a.view.publicRef });
    const fresh = await registrations.ticketByToken(a.view.accessToken);
    expect(fresh?.payload).toMatch(/^HPT1\./);
    expect(fresh?.payload).not.toBe(a.payload);
    expect((await checkIn.resolve(a.payload)).view.verdict).toBe("NOT_FOUND");
    expect((await checkIn.resolve(fresh?.payload ?? "")).view.verdict).toBe("READY");
    const mails = await db.emailOutbox.findMany({ where: { registrationId: idA }, orderBy: { createdAt: "asc" }, select: { kind: true, status: true } });
    expect(mails.filter((mail) => mail.status === "QUEUED" && mail.kind !== "REGISTRATION_CONFIRMATION").map((mail) => mail.kind)).toEqual(["TICKET_DELIVERY"]);
    expect(mails.some((mail) => mail.kind === "TICKET_RESEND" && mail.status === "CANCELLED")).toBe(true);
    expect(await db.ticket.count({ where: { registrationId: idA } })).toBe(1);

    await checkIn.confirm({ code: fresh?.payload ?? "", identityNote: undefined, adminId: ids[0] ?? "" });
    expect(await ticketAdmin.reissue(idA)).toEqual({ kind: "checked-in" });
    await review.revokeApproval({ attemptId: b.attempt.id, reason: "Salah setujui", adminId: ids[0] ?? "" });
    expect(await ticketAdmin.reissue(await idOf(b.view.publicRef))).toEqual({ kind: "no-ticket" });
    expect(await ticketAdmin.resend(await idOf(b.view.publicRef))).toEqual({ kind: "no-ticket" });
    const after = await ticketAdmin.list({ q: "", status: "all", offset: 0, limit: 25 });
    expect(after?.stats).toMatchObject({ issued: 2, checkedIn: 1, revoked: 1, undelivered: 1, failed: 1 });
    expect((await ticketAdmin.list({ q: "", status: "revoked", offset: 0, limit: 25 }))?.items[0]?.ticket).toMatchObject({ status: "REVOKED" });
    expect(await ticketAdmin.reissue(randomUUID())).toEqual({ kind: "not-found" });
  });

  it("HTTP tickets: organizer only, reissue needs a reason and is audited", async () => {
    const audit = new PrismaAuditRecorder(db);
    const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
      auth: { authService: new AuthService({ repository: new PrismaAuthRepository(db), sessionSecret: SECRET }), audit, sessionSecret: SECRET },
      ticketAdmin
    });
    const { view } = await paid("t-http@example.test");
    const id = await idOf(view.publicRef);
    const scanner = request.agent(app);
    await scanner.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: scannerEmail, password });
    expect((await scanner.get("/api/v1/admin/tickets")).status).toBe(403);

    const admin = request.agent(app);
    const login = await admin.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: adminEmail, password });
    const csrf = (login.body as { data: { csrfToken: string } }).data.csrfToken;
    const list = await admin.get("/api/v1/admin/tickets?status=undelivered");
    expect(list.status).toBe(200);
    expect(list.headers["cache-control"]).toBe("no-store");
    expect((list.body as { data: { items: Array<{ publicRef: string }> } }).data.items.map((item) => item.publicRef)).toEqual([view.publicRef]);
    expect((await admin.post(`/api/v1/admin/tickets/${id}/reissue`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ reason: "x" })).status).toBe(422);
    const reissued = await admin.post(`/api/v1/admin/tickets/${id}/reissue`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ reason: "QR tersebar di grup" });
    expect(reissued.status).toBe(200);
    expect(await db.auditLog.count({ where: { entityId: id, eventType: "TICKET_REISSUED", reason: "QR tersebar di grup" } })).toBe(1);
    // A fresh delivery is waiting, so a resend now does not stack another email.
    const resend = await admin.post(`/api/v1/admin/tickets/${id}/resend`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({});
    expect(resend.status).toBe(200);
    expect((resend.body as { data: { queued: boolean } }).data.queued).toBe(false);
    expect((await admin.post(`/api/v1/admin/tickets/${randomUUID()}/reissue`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ reason: "Tidak ada" })).status).toBe(404);
  });

  it("dashboard: verified revenue only, quota/attendance match the menus, door view hides money and people", async () => {
    const dashboard = new DashboardService(db, { eventSettings: new PrismaEventSettingsRepository(db), participants, tickets: ticketAdmin });
    const done = await paid("d-paid@example.test");
    const team = await register("d-team@example.test", "TOURNAMENT");
    await registrations.uploadProof({ token: team.view.accessToken, bytes: PNG, declaredType: "image/png", fileName: "t.png" });
    await register("d-wait@example.test");
    const guest = await guests.create({ name: "Tamu Dasbor" });
    if (guest.kind !== "created") throw new Error("guest");
    await guests.checkIn({ guestId: guest.guest.id, adminId: ids[0] ?? "", identityNote: "KTP" });
    await guests.create({ name: "Tamu Dasbor Dua" });
    await checkIn.confirm({ code: done.payload, identityNote: undefined, adminId: ids[0] ?? "" });

    const full = await dashboard.read("full");
    expect(full?.attendance).toEqual({ participants: { checkedIn: 1, expected: 1 }, guests: { checkedIn: 1, total: 2 } });
    expect(full?.full?.revenue).toMatchObject({ verifiedIdr: 150000, pendingIdr: 350000, pendingCount: 1 });
    expect(full?.full?.revenue.oldestPendingAt).not.toBeNull();
    expect(full?.full?.registrations).toEqual({ total: 3, awaitingPayment: 1, awaitingReview: 1, confirmed: 1 });
    expect(full?.full?.categories.map((row) => [row.type, row.confirmed, row.held, row.remaining])).toEqual([
      ["TOURNAMENT", 0, 1, 3],
      ["FUN_MATCH", 1, 0, 9]
    ]);
    expect(full?.full?.tickets).toMatchObject({ issued: 1, undelivered: 0 });
    expect(full?.full?.recent).toHaveLength(3);

    const door = await dashboard.read("door");
    expect(door?.full).toBeNull();
    expect(JSON.stringify(door)).not.toContain("example.test");

    const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
      auth: { authService: new AuthService({ repository: new PrismaAuthRepository(db), sessionSecret: SECRET }), audit: new PrismaAuditRecorder(db), sessionSecret: SECRET },
      dashboard
    });
    const scanner = request.agent(app);
    await scanner.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: scannerEmail, password });
    const doorHttp = await scanner.get("/api/v1/admin/dashboard");
    expect(doorHttp.status).toBe(200);
    expect((doorHttp.body as { data: { scope: string; full: unknown } }).data).toMatchObject({ scope: "door", full: null });
    const admin = request.agent(app);
    await admin.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email: adminEmail, password });
    const fullHttp = await admin.get("/api/v1/admin/dashboard");
    expect((fullHttp.body as { data: { scope: string } }).data.scope).toBe("full");
    expect(fullHttp.headers["cache-control"]).toBe("no-store");
    expect((await request(app).get("/api/v1/admin/dashboard")).status).toBe(401);
  });
});
