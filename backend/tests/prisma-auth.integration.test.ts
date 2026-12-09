import "dotenv/config";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/auth/auth-service.js";
import { hashPassword } from "../src/auth/password.js";
import { PrismaAuditRecorder, PrismaAuthRepository } from "../src/auth/prisma-auth-repository.js";
import { readConfig } from "../src/config.js";
import { createPrismaClient, type Database } from "../src/infrastructure/prisma.js";
import { PrismaPaymentModeWriter, PrismaPaymentSettingsReader } from "../src/modules/payment-settings/payment-settings.js";
import { assertDatabaseTarget } from "../src/infrastructure/database-target.js";
import { PrismaEventSettingsRepository, toPublicView } from "../src/modules/event-settings/event-settings.js";
import { PrismaGuestRepository } from "../src/modules/guests/guests.js";
import { TicketCrypto } from "../src/modules/tickets/ticket-crypto.js";
import { randomBytes } from "node:crypto";
import { PAYMENT_MODE_SCOPE, PrismaStepUpRepository, StepUpService } from "../src/modules/step-up/step-up.js";

const url = process.env.TEST_DATABASE_URL;

function assertDisposableTarget(connectionString: string) {
  // Only the local disposable test database (never the local/VPS development DB or production).
  const target = assertDatabaseTarget(connectionString, "test");
  if (!target.disposable) throw new Error("Integration test ditolak: database test harus disposable.");
}

const SECRET = "integration-test-secret-longer-than-32-characters";
const EMAIL = `it-${Date.now()}@example.test`;
const PASSWORD = "integration-password-123";
const DEV_PASSWORD = "integration-developer-456";

describe.skipIf(!url)("admin auth against PostgreSQL (test database)", () => {
  let db: Database;
  let adminId = "";

  beforeAll(async () => {
    assertDisposableTarget(url as string);
    db = createPrismaClient(url as string);
    const admin = await db.adminUser.create({
      data: {
        email: EMAIL,
        passwordHash: await hashPassword(PASSWORD),
        role: "DEVELOPER",
        developerCredential: { create: { passwordHash: await hashPassword(DEV_PASSWORD) } }
      }
    });
    adminId = admin.id;
  });

  afterAll(async () => {
    if (!db) return;
    await db.auditLog.deleteMany({ where: { OR: [{ actorId: adminId }, { entityId: adminId }, { eventType: "ADMIN_LOGIN_FAILED", requestId: { startsWith: "it-" } }] } });
    await db.adminUser.deleteMany({ where: { id: adminId } });
    await db.$disconnect();
  });

  function app() {
    return createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: "http://localhost:3001" }), {
      auth: {
        authService: new AuthService({ repository: new PrismaAuthRepository(db), sessionSecret: SECRET }),
        audit: new PrismaAuditRecorder(db),
        sessionSecret: SECRET
      }
    });
  }

  it("persists hashed sessions, audits, and revokes on logout", async () => {
    const agent = request.agent(app());
    const failed = await agent.post("/api/v1/admin/auth/login").set("x-request-id", "it-fail").send({ email: EMAIL, password: "wrong-password" });
    expect(failed.status).toBe(401);

    const login = await agent.post("/api/v1/admin/auth/login").send({ email: EMAIL, password: PASSWORD });
    expect(login.status).toBe(200);
    const { csrfToken } = (login.body as { data: { csrfToken: string } }).data;

    const sessions = await db.adminSession.findMany({ where: { adminId } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.role).toBe("ADMIN"); // normal password on a DEVELOPER account = ADMIN session
    expect(sessions[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    expect((await agent.get("/api/v1/admin/auth/session")).status).toBe(200);
    expect((await agent.post("/api/v1/admin/auth/logout").set("x-csrf-token", csrfToken)).status).toBe(204);
    expect((await agent.get("/api/v1/admin/auth/session")).status).toBe(401);

    const revoked = await db.adminSession.findFirst({ where: { adminId } });
    expect(revoked?.revokedAt).not.toBeNull();

    const events = await db.auditLog.findMany({
      where: { OR: [{ actorId: adminId }, { requestId: "it-fail" }] },
      orderBy: { createdAt: "asc" },
      select: { eventType: true, newValues: true, reason: true }
    });
    expect(events.map((event) => event.eventType)).toEqual(["ADMIN_LOGIN_FAILED", "ADMIN_LOGIN_SUCCEEDED", "ADMIN_LOGOUT"]);
    expect(JSON.stringify(events)).not.toContain(EMAIL);
  });

  it("stores a DEVELOPER session only for the developer credential", async () => {
    const response = await request(app()).post("/api/v1/admin/auth/login").send({ email: EMAIL, password: DEV_PASSWORD });
    expect(response.status).toBe(200);
    const latest = await db.adminSession.findFirst({ where: { adminId }, orderBy: { createdAt: "desc" } });
    expect(latest?.role).toBe("DEVELOPER");
  });

  it("step-up grant: stored hashed, superseded on re-issue, consumed exactly once under concurrency", async () => {
    const stepUp = new StepUpService({ repository: new PrismaStepUpRepository(db) });
    await expect(stepUp.reauthenticate({ adminId, password: PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: "it-ip" })).rejects.toMatchObject({ code: "REAUTH_INVALID" });

    const first = await stepUp.reauthenticate({ adminId, password: DEV_PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: "it-ip" });
    const second = await stepUp.reauthenticate({ adminId, password: DEV_PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: "it-ip" });
    const rows = await db.stepUpGrant.findMany({ where: { adminId }, orderBy: { createdAt: "asc" } });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.usedAt).not.toBeNull(); // first grant voided by the second
    expect(JSON.stringify(rows)).not.toContain(second.grantToken);
    await expect(stepUp.consume({ adminId, grantToken: first.grantToken, scope: PAYMENT_MODE_SCOPE, ipHash: "it-ip" })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => stepUp.consume({ adminId, grantToken: second.grantToken, scope: PAYMENT_MODE_SCOPE, ipHash: "it-ip" }))
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(4);
  });

  it("payment mode change: grant + version in one transaction, audited, existing attempts untouched", async () => {
    const stepUp = new StepUpService({ repository: new PrismaStepUpRepository(db) });
    const writer = new PrismaPaymentModeWriter(db);
    const ip = "it-ip-mode";
    const grant = async () => (await stepUp.reauthenticate({ adminId, password: DEV_PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: ip })).grantToken;
    const reason = "Uji integrasi perubahan mode";
    const event = await db.event.create({
      data: { slug: `it-mode-${Date.now()}`, title: "Integration mode event", paymentSettings: { create: { activeMode: "MANUAL", midtransReady: true } } },
      include: { paymentSettings: true }
    });
    const category = await db.category.create({ data: { eventId: event.id, type: "FUN_MATCH", title: "Fun", priceIdr: 1000, quota: 10 } });
    const registration = await db.registration.create({
      data: {
        publicRef: `IT-${Date.now()}`,
        eventId: event.id,
        categoryId: category.id,
        modeSnapshot: "MANUAL",
        priceSnapshotIdr: 1000,
        contactName: "Peserta Uji",
        email: "peserta@example.test",
        delegationType: "EXTERNAL",
        accessTokenHash: `it-${Date.now()}-hash`,
        paymentAttempts: { create: { provider: "MANUAL", amountIdr: 1000, status: "PENDING_VERIFICATION" } }
      },
      include: { paymentAttempts: true }
    });
    const settingsId = event.paymentSettings?.id as string;
    try {
      await expect(writer.change({ adminId, ipHash: ip, grantToken: undefined, activeMode: "MIDTRANS", expectedVersion: 1, reason })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });

      const token = await grant();
      await expect(writer.change({ adminId, ipHash: ip, grantToken: token, activeMode: "MIDTRANS", expectedVersion: 7, reason })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
      // Rolled back: the same grant is still usable.
      await expect(writer.change({ adminId, ipHash: ip, grantToken: token, activeMode: "MIDTRANS", expectedVersion: 1, reason })).resolves.toEqual({ from: "MANUAL", to: "MIDTRANS", version: 2 });
      await expect(writer.change({ adminId, ipHash: ip, grantToken: token, activeMode: "MANUAL", expectedVersion: 2, reason })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });

      const audit = await db.auditLog.findFirst({ where: { entityId: settingsId, eventType: "PAYMENT_MODE_CHANGED" } });
      expect(audit).toMatchObject({ actorId: adminId, reason, oldValues: { activeMode: "MANUAL", version: 1 }, newValues: { activeMode: "MIDTRANS", version: 2 } });
      const after = await db.registration.findUnique({ where: { id: registration.id }, include: { paymentAttempts: true } });
      expect(after?.modeSnapshot).toBe("MANUAL");
      expect(after?.paymentAttempts.map((attempt) => [attempt.provider, attempt.status])).toEqual([["MANUAL", "PENDING_VERIFICATION"]]);

      // Concurrent saves with one grant: exactly one wins.
      const shared = await grant();
      const race = await Promise.allSettled([1, 2, 3].map(() => writer.change({ adminId, ipHash: ip, grantToken: shared, activeMode: "MANUAL", expectedVersion: 2, reason })));
      expect(race.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect((await db.paymentSettings.findUnique({ where: { id: settingsId } }))?.version).toBe(3);

      // Midtrans not ready: rejected, nothing changes, grant preserved.
      await db.paymentSettings.update({ where: { id: settingsId }, data: { midtransReady: false } });
      const blocked = await grant();
      await expect(writer.change({ adminId, ipHash: ip, grantToken: blocked, activeMode: "MIDTRANS", expectedVersion: 3, reason })).rejects.toMatchObject({ code: "MIDTRANS_NOT_READY" });
      await expect(writer.change({ adminId, ipHash: ip, grantToken: blocked, activeMode: "MANUAL", expectedVersion: 3, reason })).rejects.toMatchObject({ code: "MODE_UNCHANGED" });
      expect(await db.paymentSettings.findUnique({ where: { id: settingsId } })).toMatchObject({ activeMode: "MANUAL", version: 3 });
    } finally {
      await db.paymentAttempt.deleteMany({ where: { registrationId: registration.id } });
      await db.registration.delete({ where: { id: registration.id } });
      await db.auditLog.deleteMany({ where: { entityId: settingsId } });
      await db.event.delete({ where: { id: event.id } });
    }
  });

  it("guest list: unique codes, filters, and concurrent check-ins create exactly one attendance", async () => {
    const event = await db.event.create({ data: { slug: `it-guests-${Date.now()}`, title: "Integration guests" } });
    const guests = new PrismaGuestRepository(db, TicketCrypto.forTests(randomBytes(32)));
    try {
      const first = await guests.create({ name: "Tamu Satu", invitationRef: "IT-VIP-1" });
      expect(first.kind).toBe("created");
      expect(await guests.create({ name: "Tamu Dua", invitationRef: "IT-VIP-1" })).toEqual({ kind: "duplicate-ref" });
      const second = await guests.create({ name: "Tamu Dua" });
      expect(second.kind === "created" && second.guest.invitationRef).toMatch(/^TAMU-/);
      const id = first.kind === "created" ? first.guest.id : "";

      const results = await Promise.all(Array.from({ length: 5 }, () => guests.checkIn({ guestId: id, adminId, identityNote: "KTP dicocokkan" })));
      expect(results.filter((result) => result.kind === "checked-in")).toHaveLength(1);
      expect(results.filter((result) => result.kind === "already")).toHaveLength(4);
      expect(await db.guestAttendance.count({ where: { guestId: id } })).toBe(1);

      const pending = await guests.list({ q: "", status: "pending", offset: 0, limit: 50 });
      expect(pending?.items.map((guest) => guest.name)).toEqual(["Tamu Dua"]);
      expect(pending?.totals).toEqual({ all: 2, checkedIn: 1 });
      const search = await guests.list({ q: "vip", status: "all", offset: 0, limit: 50 });
      expect(search?.items.map((guest) => guest.checkIn?.by)).toEqual([EMAIL]);

      // Delete: a checked-in guest goes together with its attendance; deleting again finds nothing.
      const removed = await guests.remove(id);
      expect(removed.kind === "deleted" && removed.guest.checkIn?.by).toBe(EMAIL);
      expect(await db.guestAttendance.count({ where: { guestId: id } })).toBe(0);
      const otherId = second.kind === "created" ? second.guest.id : "";
      expect((await guests.remove(otherId)).kind).toBe("deleted");
      expect(await guests.remove(otherId)).toEqual({ kind: "not-found" });
      expect(await db.guest.count({ where: { eventId: event.id } })).toBe(0);
    } finally {
      await db.guestAttendance.deleteMany({ where: { guest: { eventId: event.id } } });
      await db.event.delete({ where: { id: event.id } });
    }
  });

  it("event settings: slot counting, quota floor, optimistic saves, publish rules, benefits, public view", async () => {
    const repo = new PrismaEventSettingsRepository(db);
    const now = new Date();
    const event = await db.event.create({ data: { slug: `it-settings-${Date.now()}`, title: "Integration settings" } });
    const payment = await db.paymentSettings.create({ data: { eventId: event.id, activeMode: "MANUAL" } });
    const tournament = await db.category.create({ data: { eventId: event.id, type: "TOURNAMENT", title: "Mini Tournament", priceIdr: 0, quota: 0, teamSize: 2 } });
    const fun = await db.category.create({ data: { eventId: event.id, type: "FUN_MATCH", title: "Fun Match", priceIdr: 0, quota: 0 } });
    const registration = (status: "PENDING" | "CONFIRMED" | "CANCELLED" | "NEEDS_REVIEW" | "EXPIRED", expires: Date | null, n: number) => ({
      publicRef: `IT-S-${Date.now()}-${n}`,
      eventId: event.id,
      categoryId: tournament.id,
      modeSnapshot: "MANUAL" as const,
      priceSnapshotIdr: 100000,
      contactName: "Peserta Uji",
      email: "peserta@example.test",
      delegationType: "EXTERNAL" as const,
      accessTokenHash: `it-s-${Date.now()}-${n}`,
      status,
      reservationExpiresAt: expires
    });
    await db.registration.createMany({
      data: [
        registration("CONFIRMED", null, 1),
        registration("NEEDS_REVIEW", null, 2),
        registration("PENDING", new Date(now.getTime() + 60_000), 3), // proof uploaded below: counted
        registration("PENDING", new Date(now.getTime() + 60_000), 4), // form only, no proof: not counted (OWN-1209-1)
        registration("CANCELLED", null, 5) // not counted
      ]
    });
    const withProof = await db.registration.findFirstOrThrow({ where: { eventId: event.id, publicRef: { endsWith: "-3" } }, select: { id: true } });
    await db.paymentAttempt.create({ data: { registrationId: withProof.id, provider: "MANUAL", amountIdr: 100000, status: "PENDING_VERIFICATION" } });
    try {
      const draft = await repo.read(now);
      const t0 = draft?.categories.find((category) => category.type === "TOURNAMENT");
      expect(t0).toMatchObject({ used: 3, state: "upcoming" });
      expect(toPublicView(draft)).toEqual({ published: false, schedule: draft?.event.schedule });

      const base = { title: "Mini Tournament", description: "Format grup.", teamSize: 2, active: true };
      await expect(repo.updateCategory({ ...base, priceIdr: 350000, quota: 2, categoryId: tournament.id, expectedUpdatedAt: t0?.updatedAt ?? "", now })).rejects.toMatchObject({ code: "QUOTA_BELOW_USED" });
      const saved = await repo.updateCategory({ ...base, priceIdr: 350000, quota: 4, categoryId: tournament.id, expectedUpdatedAt: t0?.updatedAt ?? "", now });
      expect(saved.after).toMatchObject({ priceIdr: 350000, quota: 4, used: 3, remaining: 1, benefits: [], prize: null });
      // Stale editor (old updatedAt) is rejected.
      await expect(repo.updateCategory({ ...base, priceIdr: 1, quota: 4, categoryId: tournament.id, expectedUpdatedAt: t0?.updatedAt ?? "", now })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });

      // Shared benefits (both categories, entered order kept) + tournament-only prize; other publishedContent keys survive.
      await db.event.update({ where: { id: event.id }, data: { publishedContent: { notice: "tetap" } } });
      const e0 = await repo.read(now);
      const extras = { benefits: [{ label: "Jersey Eksklusif", quantity: 1 }, { label: "Snack", quantity: 2 }], tournamentPrize: "Rp1.500.000 + medali" };
      await repo.updateEventExtras({ ...extras, expectedUpdatedAt: e0?.event.updatedAt ?? "", now });
      await expect(repo.updateEventExtras({ ...extras, expectedUpdatedAt: e0?.event.updatedAt ?? "", now })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
      const e1 = await repo.read(now);
      expect(e1?.event).toMatchObject(extras);
      expect(e1?.categories.map((category) => [category.type, category.prize, category.benefits])).toEqual([
        ["TOURNAMENT", "Rp1.500.000 + medali", extras.benefits],
        ["FUN_MATCH", null, extras.benefits]
      ]);
      expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).publishedContent).toMatchObject({ notice: "tetap" });
      expect(await db.categoryBenefit.count({ where: { categoryId: fun.id, active: true } })).toBe(2);
      // Removing a benefit deactivates it instead of deleting it, in every category.
      await repo.updateEventExtras({ benefits: [{ label: "Snack", quantity: 3 }], tournamentPrize: "", expectedUpdatedAt: e1?.event.updatedAt ?? "", now });
      const e2 = await repo.read(now);
      expect(e2?.categories.map((category) => [category.prize, category.benefits])).toEqual([
        [null, [{ label: "Snack", quantity: 3 }]],
        [null, [{ label: "Snack", quantity: 3 }]]
      ]);
      for (const id of [tournament.id, fun.id]) {
        expect(await db.categoryBenefit.count({ where: { categoryId: id } })).toBe(2);
        expect(await db.categoryBenefit.count({ where: { categoryId: id, active: true } })).toBe(1);
      }

      // Schedule: start/venue/meeting in columns, end + confirmed in publishedContent (other keys kept).
      const s0 = await repo.read(now);
      expect(s0?.event.schedule).toEqual({ startsAt: null, endsAt: null, venue: null, venueAddress: null, venueMapsUrl: null, technicalMeetingAt: null, confirmed: false });
      await repo.updateEventSchedule({ title: "BREAK THE COURT: VOLUME 1", startsAt: "2026-12-12T15:00:00+07:00", endsAt: "2026-12-12T21:00:00+07:00", venue: "", venueAddress: "Jl. Uji 1 (TEST)", venueMapsUrl: "https://maps.app.goo.gl/TestOnly1", technicalMeetingAt: "2026-12-09T19:00:00+07:00", confirmed: false, expectedUpdatedAt: s0?.event.updatedAt ?? "", now });
      const s1 = await repo.read(now);
      expect(s1?.event.schedule).toEqual({ startsAt: "2026-12-12T08:00:00.000Z", endsAt: "2026-12-12T14:00:00.000Z", venue: null, venueAddress: "Jl. Uji 1 (TEST)", venueMapsUrl: "https://maps.app.goo.gl/TestOnly1", technicalMeetingAt: "2026-12-09T12:00:00.000Z", confirmed: false });
      expect(s1?.event).toMatchObject({ title: "BREAK THE COURT: VOLUME 1", tournamentPrize: "", benefits: [{ label: "Snack", quantity: 3 }] });
      expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).publishedContent).toMatchObject({ notice: "tetap" });
      await expect(repo.updateEventSchedule({ title: "x x x", startsAt: null, endsAt: null, venue: "", technicalMeetingAt: null, confirmed: false, expectedUpdatedAt: s0?.event.updatedAt ?? "", now })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });

      // Publishing needs the official manual-transfer account first.
      const noBank = await repo.read(now);
      await expect(repo.updateEventStatus({ status: "PUBLISHED", expectedUpdatedAt: noBank?.event.updatedAt ?? "", now })).rejects.toMatchObject({ code: "PAYMENT_NOT_CONFIGURED" });
      await db.paymentSettings.update({ where: { id: payment.id }, data: { manualBankConfig: { bankName: "Bank Uji", accountNumber: "1234567890", accountHolder: "Panitia Uji", notes: "" } } });

      // Publishing: the fun match is inactive (fine); tournament is complete.
      const settings = await repo.read(now);
      await repo.updateEventStatus({ status: "PUBLISHED", expectedUpdatedAt: settings?.event.updatedAt ?? "", now });
      const published = toPublicView(await repo.read(now));
      expect(published.published && published.categories.map((category) => [category.type, category.state, category.remaining])).toEqual([
        ["TOURNAMENT", "open", 1],
        ["FUN_MATCH", "closed", 0]
      ]);

      // Opening the fun match with price 0 while published is refused.
      const funView = (await repo.read(now))?.categories.find((category) => category.id === fun.id);
      await expect(repo.updateCategory({ title: "Fun Match", description: "", teamSize: null, active: true, priceIdr: 0, quota: 10, categoryId: fun.id, expectedUpdatedAt: funView?.updatedAt ?? "", now })).rejects.toMatchObject({ code: "CATEGORY_INCOMPLETE" });

      // One more confirmed registration fills the last slot → full.
      await db.registration.create({ data: registration("CONFIRMED", null, 6) });
      const full = toPublicView(await repo.read(now));
      expect(full.published && full.categories[0]).toMatchObject({ type: "TOURNAMENT", state: "full", remaining: 0 });

      // Back to draft is allowed; publishing with nothing open is refused.
      const latest = await repo.read(now);
      await repo.updateEventStatus({ status: "DRAFT", expectedUpdatedAt: latest?.event.updatedAt ?? "", now });
      const t1 = (await repo.read(now))?.categories.find((category) => category.id === tournament.id);
      await repo.updateCategory({ ...base, active: false, priceIdr: 350000, quota: 4, categoryId: tournament.id, expectedUpdatedAt: t1?.updatedAt ?? "", now });
      const again = await repo.read(now);
      await expect(repo.updateEventStatus({ status: "PUBLISHED", expectedUpdatedAt: again?.event.updatedAt ?? "", now })).rejects.toMatchObject({ code: "NOTHING_TO_PUBLISH" });
    } finally {
      await db.paymentAttempt.deleteMany({ where: { registration: { eventId: event.id } } });
      await db.registration.deleteMany({ where: { eventId: event.id } });
      await db.event.delete({ where: { id: event.id } });
    }
  });

  it("reads payment settings and open attempts from the database", async () => {
    const slug = `it-event-${Date.now()}`;
    const event = await db.event.create({
      data: { slug, title: "Integration event", paymentSettings: { create: { activeMode: "MANUAL", midtransReady: false } } }
    });
    try {
      const view = await new PrismaPaymentSettingsReader(db).read();
      expect(view).toMatchObject({ event: { slug }, activeMode: "MANUAL", midtransReady: false, version: 1, pendingByProvider: { MANUAL: 0, MIDTRANS: 0 }, changeAvailable: true });
    } finally {
      await db.event.delete({ where: { id: event.id } });
    }
  });
});
