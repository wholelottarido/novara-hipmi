import "dotenv/config";
import { registrationCreateRequestSchema } from "@hipmi/contracts";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MemoryAuditRecorder } from "../src/auth/audit.js";
import { AuthService } from "../src/auth/auth-service.js";
import { readConfig } from "../src/config.js";
import { assertDatabaseTarget } from "../src/infrastructure/database-target.js";
import { createPrismaClient, type Database } from "../src/infrastructure/prisma.js";
import { RegistrationService, hashAccessToken } from "../src/modules/registrations/registrations.js";
import { MemoryAuthRepository } from "./support/memory-auth.js";

const url = process.env.TEST_DATABASE_URL;
const SECRET = "integration-test-secret-longer-than-32-characters";
const ORIGIN = "http://localhost:3001";

/** Same schema the HTTP route applies (normalizes email, strips unknown fields such as a forged price). */
const parse = (body: Record<string, unknown>, email?: string) => registrationCreateRequestSchema.parse(email ? { ...body, email } : body);

const tournamentBody = (overrides: Record<string, unknown> = {}) => ({
  categoryType: "TOURNAMENT",
  teamName: "Tim Uji",
  contactName: "Perwakilan Uji",
  members: ["Pemain Putra", "Pemain Putri"],
  email: "Perwakilan@Example.test",
  delegationType: "HIPMI_PT",
  institution: "Universitas Uji",
  whatsapp: "0812 3456 7890",
  consent: true,
  idempotencyKey: randomUUID(),
  ...overrides
});
const funBody = (overrides: Record<string, unknown> = {}) => ({
  categoryType: "FUN_MATCH",
  contactName: "Peserta Uji",
  email: "peserta@example.test",
  delegationType: "EXTERNAL",
  institution: "Umum",
  whatsapp: "0812 3456 7890",
  consent: true,
  idempotencyKey: randomUUID(),
  ...overrides
});

describe.skipIf(!url)("registration against PostgreSQL (test database)", () => {
  let db: Database;
  let eventId = "";
  let tournamentId = "";
  let funId = "";
  let now = new Date();
  let service: RegistrationService;

  beforeAll(() => {
    const target = assertDatabaseTarget(url, "test");
    if (!target.disposable) throw new Error("Integration test ditolak: database test harus disposable.");
    db = createPrismaClient(url as string);
    service = new RegistrationService({ db, secret: SECRET, holdHours: 24, now: () => now });
  });

  beforeEach(async () => {
    now = new Date();
    const event = await db.event.create({
      data: {
        slug: `it-reg-${Date.now()}`,
        title: "Integration registration",
        status: "PUBLISHED",
        paymentSettings: { create: { activeMode: "MANUAL" } },
        categories: {
          create: [
            { type: "TOURNAMENT", title: "Mini Tournament", priceIdr: 350000, quota: 2, teamSize: 2, active: true },
            { type: "FUN_MATCH", title: "Funmatch", priceIdr: 175000, quota: 40, active: true }
          ]
        }
      },
      include: { categories: true }
    });
    eventId = event.id;
    tournamentId = event.categories.find((category) => category.type === "TOURNAMENT")?.id ?? "";
    funId = event.categories.find((category) => category.type === "FUN_MATCH")?.id ?? "";
  });

  afterEach(async () => {
    await db.emailOutbox.deleteMany({ where: { registration: { eventId } } });
    await db.paymentAttempt.deleteMany({ where: { registration: { eventId } } });
    await db.registration.deleteMany({ where: { eventId } });
    await db.event.delete({ where: { id: eventId } });
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it("charges HIPMI PT UNJ members their own price when set; everyone else pays the public price", async () => {
    // No member price: both delegations pay the public price.
    const before = await service.create(parse(funBody({ delegationType: "HIPMI_PT", institution: "UNJ" }), "anggota0@example.test"));
    expect(before.view).toMatchObject({ ticketPriceIdr: 175000, amountIdr: 175000 });

    await db.category.update({ where: { id: funId }, data: { memberPriceIdr: 160000 } });
    const member = await service.create(parse(funBody({ delegationType: "HIPMI_PT", institution: "UNJ", priceIdr: 1 }), "anggota@example.test"));
    expect(member.view).toMatchObject({ ticketPriceIdr: 160000, amountIdr: 160000 });
    const external = await service.create(parse(funBody(), "eksternal@example.test"));
    expect(external.view).toMatchObject({ ticketPriceIdr: 175000, amountIdr: 175000 });
    const row = await db.registration.findFirstOrThrow({ where: { publicRef: member.view.publicRef }, include: { paymentAttempts: true } });
    expect(row.priceSnapshotIdr).toBe(160000);
    expect(row.paymentAttempts).toMatchObject([{ amountIdr: 160000 }]);

    // Changing the member price later never alters an existing registration.
    await db.category.update({ where: { id: funId }, data: { memberPriceIdr: 150000 } });
    expect(await service.statusByToken(member.view.accessToken)).toMatchObject({ ticketPriceIdr: 160000, amountIdr: 160000 });
  });

  it("adds the event's admin fee to the payment amount, snapshots it, and keeps the ticket price separate", async () => {
    await db.event.update({ where: { id: eventId }, data: { publishedContent: { adminFeeIdr: 5000 } } });
    const { view } = await service.create(parse(funBody({ priceIdr: 1, adminFeeIdr: 0 }), "fee@example.test"));
    expect(view).toMatchObject({ amountIdr: 180000, ticketPriceIdr: 175000, adminFeeIdr: 5000 });
    const row = await db.registration.findFirstOrThrow({ where: { publicRef: view.publicRef }, include: { paymentAttempts: true } });
    expect(row.priceSnapshotIdr).toBe(175000);
    expect(row.paymentAttempts).toMatchObject([{ amountIdr: 180000 }]);

    // A later fee change never alters an existing registration.
    await db.event.update({ where: { id: eventId }, data: { publishedContent: { adminFeeIdr: 10000 } } });
    const status = await service.statusByToken(view.accessToken);
    expect(status).toMatchObject({ amountIdr: 180000, ticketPriceIdr: 175000, adminFeeIdr: 5000 });
  });

  it("snapshots server price and mode, stores only the token hash, and opens a pending manual attempt", async () => {
    const body = tournamentBody({ priceIdr: 1, amountIdr: 1 }); // tampering fields are ignored
    const { view, created } = await service.create(parse(body, "perwakilan@example.test"));
    expect(created).toBe(true);
    expect(view).toMatchObject({ amountIdr: 350000, paymentMode: "MANUAL", status: "PENDING", category: { type: "TOURNAMENT" } });
    expect(view.publicRef).toMatch(/^REG-[A-HJ-NP-Z2-9]{8}$/);
    const row = await db.registration.findFirstOrThrow({ where: { publicRef: view.publicRef }, include: { teamMembers: { orderBy: { sortOrder: "asc" } }, paymentAttempts: true } });
    expect(row).toMatchObject({ priceSnapshotIdr: 350000, modeSnapshot: "MANUAL", teamName: "Tim Uji", accessTokenHash: hashAccessToken(view.accessToken) });
    expect(JSON.stringify(row)).not.toContain(view.accessToken);
    expect(row.teamMembers.map((member) => member.name)).toEqual(["Pemain Putra", "Pemain Putri"]);
    expect(row.paymentAttempts).toMatchObject([{ provider: "MANUAL", amountIdr: 350000, status: "PENDING_PAYMENT" }]);
    expect(row.reservationExpiresAt?.getTime()).toBe(now.getTime() + 24 * 3600 * 1000);
  });

  it("returns the same registration for a double submit and rejects a reused key with other data", async () => {
    const body = parse(funBody(), "peserta@example.test");
    const first = await service.create(body);
    const second = await service.create(body);
    expect(second.created).toBe(false);
    expect(second.view).toEqual(first.view);
    expect(await db.registration.count({ where: { eventId } })).toBe(1);
    await expect(service.create({ ...body, email: "lain@example.test" })).rejects.toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
  });

  /** What a transfer-proof upload does to the slot count (OWN-1209-1); the upload itself is tested with storage elsewhere. */
  const hold = (publicRef: string) => db.paymentAttempt.updateMany({ where: { registration: { publicRef } }, data: { status: "PENDING_VERIFICATION" } });

  it("unpaid registrations take no slot; a category full of paid/under-review registrations refuses new ones", async () => {
    const first = await service.create(parse(tournamentBody(), "a@example.test"));
    await hold(first.view.publicRef); // 1 of 2 used
    // Filling in the form alone never takes a slot, so concurrent sign-ups all get through.
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, index) => service.create(parse(tournamentBody({ teamName: `Tim ${index}` }), `t${index}@example.test`)))
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(6);
    expect(await db.registration.count({ where: { categoryId: tournamentId } })).toBe(7);
    const second = results[0]?.status === "fulfilled" ? results[0].value : null;
    await hold(second?.view.publicRef ?? "");
    await expect(service.create(parse(tournamentBody(), "late@example.test"))).rejects.toMatchObject({ code: "CATEGORY_FULL" });
    expect((await service.statusByToken(results[1]?.status === "fulfilled" ? results[1].value.view.accessToken : ""))?.slots).toEqual({ left: 0, full: true });
    expect((await service.statusByToken(first.view.accessToken))?.slots).toEqual({ left: 0, full: false }); // holds its own slot
  });

  it("a rejected proof or a cancelled registration gives the slot back", async () => {
    const a = await service.create(parse(tournamentBody(), "a@example.test"));
    const b = await service.create(parse(tournamentBody(), "b@example.test"));
    await hold(a.view.publicRef);
    await hold(b.view.publicRef);
    await expect(service.create(parse(tournamentBody(), "c@example.test"))).rejects.toMatchObject({ code: "CATEGORY_FULL" });
    await db.paymentAttempt.updateMany({ where: { registration: { publicRef: a.view.publicRef } }, data: { status: "REJECTED" } });
    await db.registration.update({ where: { publicRef: a.view.publicRef }, data: { reservationExpiresAt: new Date(now.getTime() - 1000) } });
    await db.registration.update({ where: { publicRef: b.view.publicRef }, data: { status: "CANCELLED" } });
    await expect(service.create(parse(tournamentBody(), "c@example.test"))).resolves.toMatchObject({ created: true });
    expect((await service.statusByToken(a.view.accessToken))?.status).toBe("EXPIRED");
  });

  it("refuses closed, draft, out-of-window, wrong team size and unavailable payment mode", async () => {
    await db.category.update({ where: { id: funId }, data: { active: false } });
    await expect(service.create(parse(funBody(), "x@example.test"))).rejects.toMatchObject({ code: "REGISTRATION_CLOSED" });
    await expect(service.create(parse(tournamentBody({ members: ["Satu"] }), "x@example.test"))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await db.event.update({ where: { id: eventId }, data: { registrationCloseAt: new Date(now.getTime() - 1000) } });
    await expect(service.create(parse(tournamentBody(), "x@example.test"))).rejects.toMatchObject({ code: "REGISTRATION_CLOSED" });
    await db.event.update({ where: { id: eventId }, data: { registrationCloseAt: null, registrationOpenAt: new Date(now.getTime() + 60_000) } });
    await expect(service.create(parse(tournamentBody(), "x@example.test"))).rejects.toMatchObject({ code: "REGISTRATION_CLOSED", message: expect.stringContaining("belum dibuka") as unknown });
    await db.event.update({ where: { id: eventId }, data: { registrationOpenAt: null, status: "DRAFT" } });
    await expect(service.create(parse(tournamentBody(), "x@example.test"))).rejects.toMatchObject({ code: "REGISTRATION_CLOSED" });
    await db.event.update({ where: { id: eventId }, data: { status: "PUBLISHED" } });
    await db.paymentSettings.update({ where: { eventId }, data: { activeMode: "MIDTRANS" } });
    await expect(service.create(parse(tournamentBody(), "x@example.test"))).rejects.toMatchObject({ code: "PAYMENT_METHOD_UNAVAILABLE", status: 503 });
    expect(await db.registration.count({ where: { eventId } })).toBe(0);
  });

  it("HTTP: create sets the private cookie; /me and the access link only reach that registration", async () => {
    const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
      auth: { authService: new AuthService({ repository: new MemoryAuthRepository(), sessionSecret: SECRET }), audit: new MemoryAuditRecorder(), sessionSecret: SECRET },
      registrations: { service }
    });
    const owner = request.agent(app);
    const created = await owner.post("/api/v1/registrations").set("Origin", ORIGIN).send(funBody());
    expect(created.status).toBe(201);
    expect(created.headers["cache-control"]).toBe("no-store");
    const cookie = (created.headers["set-cookie"] as unknown as string[]).find((value) => value.startsWith("hipmi_reg="));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    const { accessToken, publicRef } = (created.body as { data: { accessToken: string; publicRef: string } }).data;

    const me = await owner.get("/api/v1/registrations/me");
    expect(me.status).toBe(200);
    expect((me.body as { data: { publicRef: string; email: string; amountIdr: number } }).data).toMatchObject({ publicRef, email: "peserta@example.test", amountIdr: 175000 });

    // Another device: nothing without the link; the link works; a wrong token does not.
    const other = request.agent(app);
    expect((await other.get("/api/v1/registrations/me")).status).toBe(401);
    expect((await other.post("/api/v1/registrations/access").set("Origin", ORIGIN).send({ token: "x".repeat(43) })).status).toBe(401);
    const exchanged = await other.post("/api/v1/registrations/access").set("Origin", ORIGIN).send({ token: accessToken });
    expect(exchanged.status).toBe(200);
    expect((await other.get("/api/v1/registrations/me")).status).toBe(200);
    expect((await other.delete("/api/v1/registrations/me").set("Origin", ORIGIN)).status).toBe(204);
    expect((await other.get("/api/v1/registrations/me")).status).toBe(401);

    expect((await request(app).post("/api/v1/registrations").set("Origin", ORIGIN).send({ ...funBody(), consent: false })).status).toBe(422);
    expect((await request(app).post("/api/v1/registrations").set("Origin", "https://evil.example").send(funBody())).status).toBe(403);
  });
});
