import { randomUUID } from "node:crypto";
import type { GuestListQuery, GuestView } from "@hipmi/contracts";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MemoryAuditRecorder } from "../src/auth/audit.js";
import { AuthService } from "../src/auth/auth-service.js";
import { hashPassword } from "../src/auth/password.js";
import { readConfig } from "../src/config.js";
import { generateInvitationRef, type CheckInResult, type CreateGuestResult, type DeleteGuestResult, type GuestRepository, type InviteGuestResult, type NewGuest } from "../src/modules/guests/guests.js";
import { MemoryAuthRepository } from "./support/memory-auth.js";

const SECRET = "test-only-secret-that-is-longer-than-32-characters";
const ORIGIN = "http://localhost:3001";
const PASSWORD = "account password one";
const DEV_PASSWORD = "developer password two";
let passwordHash = "";
let devPasswordHash = "";

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  devPasswordHash = await hashPassword(DEV_PASSWORD);
});

/** In-memory GuestRepository mirroring the Prisma semantics (unique ref, one attendance). */
class MemoryGuestRepository implements GuestRepository {
  readonly guests: GuestView[] = [];
  hasEvent = true;

  list(query: GuestListQuery) {
    if (!this.hasEvent) return Promise.resolve(null);
    const q = query.q.toLowerCase();
    const matched = this.guests
      .filter((guest) => !q || guest.name.toLowerCase().includes(q) || guest.invitationRef.toLowerCase().includes(q))
      .filter((guest) => (query.status === "all" ? true : query.status === "checked-in" ? guest.checkIn !== null : guest.checkIn === null));
    return Promise.resolve({
      event: { slug: "demo", title: "Demo" },
      items: matched.slice(query.offset, query.offset + query.limit),
      matched: matched.length,
      totals: { all: this.guests.length, checkedIn: this.guests.filter((guest) => guest.checkIn).length }
    });
  }

  create(input: NewGuest): Promise<CreateGuestResult> {
    if (!this.hasEvent) return Promise.resolve({ kind: "no-event" });
    const invitationRef = input.invitationRef ?? generateInvitationRef();
    if (this.guests.some((guest) => guest.invitationRef === invitationRef)) return Promise.resolve({ kind: "duplicate-ref" });
    const guest: GuestView = {
      id: randomUUID(),
      invitationRef,
      name: input.name,
      delegationInfo: input.delegationInfo ?? null,
      notes: input.notes ?? null,
      email: input.email ?? null,
      invite: input.email ? { status: "QUEUED", at: new Date().toISOString(), lastError: null, previewOnly: false } : null,
      checkIn: null
    };
    this.guests.push(guest);
    return Promise.resolve({ kind: "created", guest });
  }

  checkIn(input: { guestId: string; adminId: string; identityNote: string }): Promise<CheckInResult> {
    const guest = this.guests.find((candidate) => candidate.id === input.guestId);
    if (!guest) return Promise.resolve({ kind: "not-found" });
    if (guest.checkIn) return Promise.resolve({ kind: "already", guest });
    guest.checkIn = { at: new Date().toISOString(), by: input.adminId, identityNote: input.identityNote };
    return Promise.resolve({ kind: "checked-in", guest });
  }

  invite(guestId: string, email: string | undefined): Promise<InviteGuestResult> {
    const guest = this.guests.find((candidate) => candidate.id === guestId);
    if (!guest) return Promise.resolve({ kind: "not-found" });
    if (guest.checkIn) return Promise.resolve({ kind: "checked-in" });
    const target = email ?? guest.email;
    if (!target) return Promise.resolve({ kind: "no-email" });
    const rotated = Boolean(email && email !== guest.email);
    if (guest.invite?.status === "QUEUED" && !rotated) return Promise.resolve({ kind: "already-queued", guest });
    guest.email = target;
    guest.invite = { status: "QUEUED", at: new Date().toISOString(), lastError: null, previewOnly: false };
    return Promise.resolve({ kind: "queued", guest, rotated });
  }

  remove(guestId: string): Promise<DeleteGuestResult> {
    const index = this.guests.findIndex((candidate) => candidate.id === guestId);
    const guest = this.guests[index];
    if (!guest) return Promise.resolve({ kind: "not-found" });
    this.guests.splice(index, 1);
    return Promise.resolve({ kind: "deleted", guest });
  }
}

function setup() {
  const repository = new MemoryAuthRepository();
  repository.addAdmin("admin@example.test", passwordHash, "ADMIN");
  repository.addAdmin("scanner@example.test", passwordHash, "SCANNER");
  repository.addAdmin("dev@example.test", passwordHash, "DEVELOPER", true, devPasswordHash);
  const audit = new MemoryAuditRecorder();
  const guests = new MemoryGuestRepository();
  const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
    auth: { authService: new AuthService({ repository, sessionSecret: SECRET }), audit, sessionSecret: SECRET },
    guests
  });
  return { app, audit, guests };
}

async function login(app: ReturnType<typeof setup>["app"], email: string, password = PASSWORD) {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email, password });
  return { agent, csrf: (response.body as { data: { csrfToken: string } }).data.csrfToken };
}

const API = "/api/v1/admin/guests";

describe("guest list API", () => {
  it("requires a session; ADMIN creates guests (generated or custom code), list is no-store", async () => {
    const { app, audit } = setup();
    expect((await request(app).get(API)).status).toBe(401);

    const { agent, csrf } = await login(app, "admin@example.test");
    const generated = await agent.post(API).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ name: "  Budi Santoso ", delegationInfo: "Ketua HIPMI PT" });
    expect(generated.status).toBe(201);
    const created = (generated.body as { data: GuestView }).data;
    expect(created).toMatchObject({ name: "Budi Santoso", delegationInfo: "Ketua HIPMI PT", notes: null, checkIn: null });
    expect(created.invitationRef).toMatch(/^TAMU-[A-HJ-NP-Z2-9]{6}$/);

    const custom = await agent.post(API).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ name: "Sari", invitationRef: "vip-01" });
    expect((custom.body as { data: GuestView }).data.invitationRef).toBe("VIP-01");
    const duplicate = await agent.post(API).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ name: "Lain", invitationRef: "VIP-01" });
    expect(duplicate.status).toBe(409);
    expect((duplicate.body as { error: { code: string; fieldErrors: Record<string, string[]> } }).error).toMatchObject({ code: "INVITATION_REF_TAKEN", fieldErrors: { invitationRef: expect.any(Array) as unknown } });

    const list = await agent.get(API);
    expect(list.status).toBe(200);
    expect(list.headers["cache-control"]).toBe("no-store");
    expect((list.body as { data: { totals: { all: number } } }).data.totals.all).toBe(2);
    expect(audit.entries.filter((entry) => entry.eventType === "GUEST_CREATED")).toHaveLength(2);
    expect(JSON.stringify(audit.entries)).not.toContain("Budi");
  });

  it("validates create input and refuses SCANNER sessions for creation", async () => {
    const { app } = setup();
    const admin = await login(app, "admin@example.test");
    expect((await admin.agent.post(API).set("Origin", ORIGIN).set("x-csrf-token", admin.csrf).send({ name: "A" })).status).toBe(422);
    expect((await admin.agent.post(API).set("Origin", ORIGIN).set("x-csrf-token", admin.csrf).send({ name: "Valid", invitationRef: "bad ref!" })).status).toBe(422);
    expect((await admin.agent.post(API).set("Origin", ORIGIN).send({ name: "Tanpa CSRF" })).status).toBe(403);
    const scanner = await login(app, "scanner@example.test");
    expect((await scanner.agent.post(API).set("Origin", ORIGIN).set("x-csrf-token", scanner.csrf).send({ name: "Tamu" })).status).toBe(403);
    expect((await scanner.agent.get(API)).status).toBe(200);
  });

  it("checks a guest in once with an identity note; a repeat returns 409 with the original check-in", async () => {
    const { app, audit, guests } = setup();
    const { agent, csrf } = await login(app, "admin@example.test");
    const guest = (await guests.create({ name: "Rina" })) as { kind: "created"; guest: GuestView };
    const path = `${API}/${guest.guest.id}/check-in`;

    expect((await agent.post(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ identityNote: "" })).status).toBe(422);
    const first = await agent.post(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ identityNote: "KTP dicocokkan" });
    expect(first.status).toBe(201);
    expect((first.body as { data: GuestView }).data.checkIn).toMatchObject({ identityNote: "KTP dicocokkan" });

    const again = await agent.post(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ identityNote: "KTP dicocokkan" });
    expect(again.status).toBe(409);
    const body = again.body as { error: { code: string }; data: GuestView };
    expect(body.error.code).toBe("ALREADY_CHECKED_IN");
    expect(body.data.checkIn?.at).toBe((first.body as { data: GuestView }).data.checkIn?.at);
    expect(audit.entries.map((entry) => entry.eventType)).toEqual(expect.arrayContaining(["GUEST_CHECKED_IN", "GUEST_CHECK_IN_DUPLICATE"]));
  });

  it("filters by status and search; rejects unknown ids, bad ids and missing events", async () => {
    const { app, guests } = setup();
    const { agent, csrf } = await login(app, "dev@example.test", PASSWORD);
    const a = (await guests.create({ name: "Andi" })) as { kind: "created"; guest: GuestView };
    await guests.create({ name: "Bela" });
    await guests.checkIn({ guestId: a.guest.id, adminId: "x", identityNote: "KTP" });
    const pending = (await agent.get(`${API}?status=pending`)).body as { data: { items: GuestView[]; matched: number } };
    expect(pending.data.items.map((guest) => guest.name)).toEqual(["Bela"]);
    const search = (await agent.get(`${API}?q=and`)).body as { data: { items: GuestView[] } };
    expect(search.data.items.map((guest) => guest.name)).toEqual(["Andi"]);
    expect((await agent.get(`${API}?status=bogus`)).status).toBe(422);

    expect((await agent.post(`${API}/${randomUUID()}/check-in`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ identityNote: "KTP" })).status).toBe(404);
    expect((await agent.post(`${API}/not-a-uuid/check-in`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ identityNote: "KTP" })).status).toBe(422);
    guests.hasEvent = false;
    expect(((await agent.get(API)).body as { error: { code: string } }).error.code).toBe("EVENT_NOT_CONFIGURED");
  });

  it("deletes guests, also after check-in (ADMIN/DEVELOPER only), audits the removed check-in without the name", async () => {
    const { app, audit, guests } = setup();
    const wrong = (await guests.create({ name: "Salah Ketik", invitationRef: "VIP-9" })) as { kind: "created"; guest: GuestView };
    const arrived = (await guests.create({ name: "Sudah Datang" })) as { kind: "created"; guest: GuestView };
    await guests.checkIn({ guestId: arrived.guest.id, adminId: "x", identityNote: "KTP" });

    const scanner = await login(app, "scanner@example.test");
    expect((await scanner.agent.delete(`${API}/${wrong.guest.id}`).set("Origin", ORIGIN).set("x-csrf-token", scanner.csrf)).status).toBe(403);
    const admin = await login(app, "admin@example.test");
    expect((await admin.agent.delete(`${API}/${wrong.guest.id}`).set("Origin", ORIGIN)).status).toBe(403); // no CSRF

    const deleted = await admin.agent.delete(`${API}/${wrong.guest.id}`).set("Origin", ORIGIN).set("x-csrf-token", admin.csrf);
    expect(deleted.status).toBe(200);
    expect(guests.guests.map((guest) => guest.name)).toEqual(["Sudah Datang"]);
    const entry = audit.entries.find((item) => item.eventType === "GUEST_DELETED");
    expect(entry).toMatchObject({ entityId: wrong.guest.id, oldValues: { invitationRef: "VIP-9" } });
    expect(JSON.stringify(audit.entries)).not.toContain("Salah Ketik");

    const checkedIn = await admin.agent.delete(`${API}/${arrived.guest.id}`).set("Origin", ORIGIN).set("x-csrf-token", admin.csrf);
    expect(checkedIn.status).toBe(200);
    expect(guests.guests).toHaveLength(0);
    const removedCheckIn = audit.entries.filter((item) => item.eventType === "GUEST_DELETED")[1];
    expect(removedCheckIn?.oldValues).toMatchObject({ checkedInAt: expect.any(String) as unknown, checkedInBy: "x" });
    expect(JSON.stringify(audit.entries)).not.toContain("Sudah Datang");
    expect((await admin.agent.delete(`${API}/${wrong.guest.id}`).set("Origin", ORIGIN).set("x-csrf-token", admin.csrf)).status).toBe(404);
  });

  it("creates guests with an email (invitation queued) and resends/corrects invitations", async () => {
    const { app, audit, guests } = setup();
    const { agent, csrf } = await login(app, "admin@example.test");
    expect((await agent.post(API).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ name: "Tamu Email", email: "bukan-email" })).status).toBe(422);
    const created = await agent.post(API).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ name: "Tamu Email", email: "Tamu@Example.test" });
    const guest = (created.body as { data: GuestView }).data;
    expect(guest).toMatchObject({ email: "tamu@example.test", invite: { status: "QUEUED" } });

    const path = `${API}/${guest.id}/invite`;
    const again = await agent.post(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({});
    expect(again.status).toBe(200);
    expect((again.body as { data: { queued: boolean } }).data.queued).toBe(false);
    const corrected = await agent.post(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ email: "benar@example.test" });
    expect(corrected.status).toBe(202);
    expect((corrected.body as { data: { guest: GuestView } }).data.guest.email).toBe("benar@example.test");
    expect(audit.entries.find((entry) => entry.eventType === "GUEST_INVITATION_QUEUED")?.newValues).toEqual({ qrRotated: true });
    expect(JSON.stringify(audit.entries)).not.toContain("benar@example.test");

    const noEmail = (await guests.create({ name: "Tanpa Email" })) as { kind: "created"; guest: GuestView };
    expect((await agent.post(`${API}/${noEmail.guest.id}/invite`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({})).status).toBe(422);
    const scanner = await login(app, "scanner@example.test");
    expect((await scanner.agent.post(path).set("Origin", ORIGIN).set("x-csrf-token", scanner.csrf).send({})).status).toBe(403);
    await guests.checkIn({ guestId: guest.id, adminId: "x", identityNote: "KTP" });
    expect((await agent.post(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({})).status).toBe(409);
  });
});
