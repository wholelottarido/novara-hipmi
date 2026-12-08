import type { AdminCategoryView, AdminEventSettingsView, CategoryUpdateRequest, EventExtrasUpdateRequest, EventScheduleUpdateRequest, EventScheduleView, EventStatusName } from "@hipmi/contracts";
import { isGoogleMapsUrl } from "@hipmi/contracts";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MemoryAuditRecorder } from "../src/auth/audit.js";
import { AuthService } from "../src/auth/auth-service.js";
import { hashPassword } from "../src/auth/password.js";
import { readConfig } from "../src/config.js";
import { scheduleText } from "../src/modules/email/email-renderer.js";
import { benefitKey, computeAvailability, readEventExtras, readSchedule, toPublicView, type EventExtras, type EventSettingsRepository } from "../src/modules/event-settings/event-settings.js";
import { MemoryAuthRepository } from "./support/memory-auth.js";

describe("computeAvailability", () => {
  it("derives the registration state on the server", () => {
    expect(computeAvailability({ eventStatus: "DRAFT", active: true, quota: 10, used: 0 })).toEqual({ state: "upcoming", used: 0, remaining: 10 });
    expect(computeAvailability({ eventStatus: "PUBLISHED", active: true, quota: 10, used: 3 })).toEqual({ state: "open", used: 3, remaining: 7 });
    expect(computeAvailability({ eventStatus: "PUBLISHED", active: true, quota: 10, used: 10 })).toMatchObject({ state: "full", remaining: 0 });
    expect(computeAvailability({ eventStatus: "PUBLISHED", active: true, quota: 5, used: 8 })).toMatchObject({ state: "full", remaining: 0 });
    expect(computeAvailability({ eventStatus: "PUBLISHED", active: false, quota: 10, used: 0 })).toMatchObject({ state: "closed" });
    expect(computeAvailability({ eventStatus: "CLOSED", active: true, quota: 10, used: 0 })).toMatchObject({ state: "closed" });
  });

  it("honours the registration window", () => {
    const now = new Date("2026-12-07T10:00:00Z");
    const base = { eventStatus: "PUBLISHED" as const, active: true, quota: 10, used: 0, now };
    expect(computeAvailability({ ...base, openAt: new Date("2026-12-08T00:00:00Z") }).state).toBe("upcoming");
    expect(computeAvailability({ ...base, closeAt: new Date("2026-12-07T10:00:00Z") }).state).toBe("closed");
    expect(computeAvailability({ ...base, openAt: new Date("2026-12-05T00:00:00Z"), closeAt: new Date("2026-12-12T00:00:00Z") }).state).toBe("open");
  });

  it("builds stable benefit keys", () => {
    expect(benefitKey("Jersey Eksklusif")).toBe("jersey-eksklusif");
    expect(benefitKey("  Makan siang & snack! ")).toBe("makan-siang-snack");
    expect(benefitKey("!!!")).toBe("benefit");
  });

  it("reads venue address and accepts only Google Maps links", () => {
    const base = { eventDate: null, venue: "Padel Barn Kemang", technicalMeetingAt: null };
    expect(readSchedule({ ...base, publishedContent: { schedule: { venueAddress: " Jl. Kemang Raya 1 ", venueMapsUrl: "https://maps.app.goo.gl/AbC123" } } })).toMatchObject({ venueAddress: "Jl. Kemang Raya 1", venueMapsUrl: "https://maps.app.goo.gl/AbC123" });
    expect(readSchedule({ ...base, publishedContent: { schedule: { venueMapsUrl: "https://evil.example/maps" } } }).venueMapsUrl).toBeNull();
    expect(isGoogleMapsUrl("https://www.google.com/maps/place/Padel")).toBe(true);
    expect(isGoogleMapsUrl("http://maps.app.goo.gl/AbC")).toBe(false);
    expect(isGoogleMapsUrl("https://www.google.com/search?q=x")).toBe(false);
    expect(isGoogleMapsUrl("javascript:alert(1)")).toBe(false);
  });

  it("reads the schedule: placeholder flag, end time only with a start, blank venue = TBA", () => {
    const eventDate = new Date("2026-12-12T08:00:00.000Z");
    expect(readSchedule({ eventDate, venue: " ", technicalMeetingAt: null, publishedContent: { schedule: { endsAt: "2026-12-12T14:00:00.000Z", confirmed: false } } })).toEqual({
      startsAt: "2026-12-12T08:00:00.000Z",
      endsAt: "2026-12-12T14:00:00.000Z",
      venue: null,
      venueAddress: null,
      venueMapsUrl: null,
      technicalMeetingAt: null,
      confirmed: false
    });
    expect(readSchedule({ eventDate: null, venue: null, technicalMeetingAt: null, publishedContent: { schedule: { endsAt: "2026-12-12T14:00:00.000Z", confirmed: true } } })).toMatchObject({ endsAt: null, confirmed: false });
    expect(scheduleText({ startsAt: "2026-12-12T08:00:00.000Z", endsAt: "2026-12-12T14:00:00.000Z", venue: null, venueAddress: null, venueMapsUrl: null, technicalMeetingAt: null, confirmed: false })).toEqual({
      when: "Sabtu, 12 Desember 2026 · 15.00–21.00 WIB",
      venue: "TBA",
      meeting: "TBA",
      tentative: true
    });
    expect(scheduleText({ startsAt: null, endsAt: null, venue: null, venueAddress: null, venueMapsUrl: null, technicalMeetingAt: "2026-12-11T12:00:00.000Z", confirmed: false }).meeting).toBe("Jumat, 11 Desember 2026 · 19.00 WIB");
    expect(scheduleText({ startsAt: null, endsAt: null, venue: "GOR Uji", venueAddress: null, venueMapsUrl: null, technicalMeetingAt: null, confirmed: false })).toEqual({ when: "TBA", venue: "GOR Uji", meeting: "TBA", tentative: false });
  });

  it("reads shared extras from publishedContent, falling back to category benefits", () => {
    expect(readEventExtras({ notice: "x", benefits: [{ label: "Snack", quantity: 1 }, { bad: true }], tournamentPrize: "Rp1.500.000 + medali" })).toEqual({
      benefits: [{ label: "Snack", quantity: 1 }],
      tournamentPrize: "Rp1.500.000 + medali",
      adminFeeIdr: 0,
      whatsappGroups: { TOURNAMENT: "", FUN_MATCH: "" }
    });
    expect(readEventExtras({ whatsappGroups: { TOURNAMENT: "https://chat.whatsapp.com/AbCdEfGhIjKl", FUN_MATCH: 5 } }).whatsappGroups).toEqual({
      TOURNAMENT: "https://chat.whatsapp.com/AbCdEfGhIjKl",
      FUN_MATCH: ""
    });
    expect(readEventExtras({ adminFeeIdr: 5000 }).adminFeeIdr).toBe(5000);
    expect(readEventExtras({ adminFeeIdr: -1 }).adminFeeIdr).toBe(0);
    expect(readEventExtras({ adminFeeIdr: "5000" }).adminFeeIdr).toBe(0);
    expect(readEventExtras(null, [{ benefits: [{ label: "Jersey", quantity: 1 }] }, { benefits: [{ label: "jersey", quantity: 2 }, { label: "Snack", quantity: 1 }] }])).toEqual({
      benefits: [{ label: "Jersey", quantity: 1 }, { label: "Snack", quantity: 1 }],
      tournamentPrize: "",
      adminFeeIdr: 0,
      whatsappGroups: { TOURNAMENT: "", FUN_MATCH: "" }
    });
  });
});

const CATEGORY: AdminCategoryView = {
  id: "8f8e4e1c-1111-4c3b-9a55-2a2b3c4d5e6f",
  type: "TOURNAMENT",
  title: "Mini Tournament",
  description: "",
  priceIdr: 0,
  memberPriceIdr: null,
  quota: 0,
  teamSize: 2,
  active: false,
  benefits: [],
  prize: null,
  updatedAt: "2026-12-06T10:00:00.000Z",
  state: "upcoming",
  used: 0,
  remaining: 0
};

class MemoryEventSettings implements EventSettingsRepository {
  status: EventStatusName = "DRAFT";
  category: AdminCategoryView = { ...CATEGORY };
  extras: EventExtras = { benefits: [], tournamentPrize: "", adminFeeIdr: 0, whatsappGroups: { TOURNAMENT: "", FUN_MATCH: "" } };
  schedule: EventScheduleView = { startsAt: null, endsAt: null, venue: null, venueAddress: null, venueMapsUrl: null, technicalMeetingAt: null, confirmed: false };
  read(): Promise<AdminEventSettingsView> {
    return Promise.resolve({
      event: { id: "e", slug: "demo", title: this.title, status: this.status, updatedAt: "2026-12-06T10:00:00.000Z", ...this.extras, schedule: this.schedule },
      categories: [{ ...this.category, benefits: this.extras.benefits, prize: this.extras.tournamentPrize || null, ...computeAvailability({ eventStatus: this.status, active: this.category.active, quota: this.category.quota, used: this.category.used }) }]
    });
  }
  updateCategory(input: CategoryUpdateRequest & { categoryId: string }) {
    const before = { ...this.category };
    this.category = { ...this.category, ...input, memberPriceIdr: input.memberPriceIdr ?? null, updatedAt: "2026-12-06T11:00:00.000Z" };
    return Promise.resolve({ before, after: this.category });
  }
  updateEventStatus(input: { status: EventStatusName }) {
    const from = this.status;
    this.status = input.status;
    return Promise.resolve({ from, to: input.status });
  }
  title = "Demo";
  updateEventSchedule(input: EventScheduleUpdateRequest) {
    const before = { title: this.title, ...this.schedule };
    this.title = input.title;
    this.schedule = { startsAt: input.startsAt, endsAt: input.endsAt, venue: input.venue || null, venueAddress: input.venueAddress || null, venueMapsUrl: input.venueMapsUrl || null, technicalMeetingAt: input.technicalMeetingAt, confirmed: input.confirmed };
    return Promise.resolve({ before, after: { title: this.title, ...this.schedule } });
  }
  updateEventExtras(input: EventExtrasUpdateRequest) {
    const before = this.extras;
    this.extras = { benefits: input.benefits, tournamentPrize: input.tournamentPrize, adminFeeIdr: input.adminFeeIdr ?? 0, whatsappGroups: input.whatsappGroups ?? { TOURNAMENT: "", FUN_MATCH: "" } };
    return Promise.resolve({ before, after: this.extras });
  }
}

const SECRET = "test-only-secret-that-is-longer-than-32-characters";
const ORIGIN = "http://localhost:3001";
const PASSWORD = "account password one";
let passwordHash = "";
beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

function setup() {
  const auth = new MemoryAuthRepository();
  auth.addAdmin("admin@example.test", passwordHash, "ADMIN");
  auth.addAdmin("scanner@example.test", passwordHash, "SCANNER");
  const audit = new MemoryAuditRecorder();
  const settings = new MemoryEventSettings();
  const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
    auth: { authService: new AuthService({ repository: auth, sessionSecret: SECRET }), audit, sessionSecret: SECRET },
    eventSettings: settings
  });
  return { app, audit, settings };
}

async function login(app: ReturnType<typeof setup>["app"], email: string) {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD });
  return { agent, csrf: (response.body as { data: { csrfToken: string } }).data.csrfToken };
}

const UPDATE = {
  title: "Mini Tournament",
  description: "Format grup lalu gugur.",
  priceIdr: 350000,
  quota: 16,
  teamSize: 2,
  active: true,
  expectedUpdatedAt: "2026-12-06T10:00:00.000Z"
};

describe("public event API", () => {
  it("hides prices and quotas while the event is a draft, shows them once published", async () => {
    const { app, settings } = setup();
    const draft = await request(app).get("/api/v1/public/event");
    expect(draft.status).toBe(200);
    expect(draft.body).toEqual({ data: { published: false, schedule: { startsAt: null, endsAt: null, venue: null, venueAddress: null, venueMapsUrl: null, technicalMeetingAt: null, confirmed: false } } });
    expect(draft.headers["cache-control"]).toBe("public, max-age=15");

    settings.status = "PUBLISHED";
    settings.category = { ...settings.category, priceIdr: 350000, quota: 16, active: true, used: 16 };
    const published = (await request(app).get("/api/v1/public/event")).body as { data: { published: true; categories: Array<Record<string, unknown>> } };
    expect(published.data.categories[0]).toMatchObject({ type: "TOURNAMENT", priceIdr: 350000, quota: 16, state: "full", remaining: 0 });
    expect(published.data.categories[0]).not.toHaveProperty("id");
  });

  it("toPublicView never leaks draft data", () => {
    expect(toPublicView(null)).toEqual({ published: false });
  });

  it("toPublicView never exposes the member price or the WhatsApp groups", () => {
    const view = toPublicView({
      event: {
        id: "e",
        slug: "s",
        title: "t",
        status: "PUBLISHED",
        updatedAt: "2026-12-06T10:00:00.000Z",
        benefits: [],
        tournamentPrize: "",
        adminFeeIdr: 0,
        whatsappGroups: { TOURNAMENT: "https://chat.whatsapp.com/Secret1234567", FUN_MATCH: "" },
        schedule: { startsAt: null, endsAt: null, venue: null, venueAddress: null, venueMapsUrl: null, technicalMeetingAt: null, confirmed: false }
      },
      categories: [{ ...CATEGORY, priceIdr: 175000, memberPriceIdr: 160000 }]
    });
    const json = JSON.stringify(view);
    expect(json).toContain("175000");
    expect(json).not.toContain("160000");
    expect(json).not.toContain("memberPrice");
    expect(json).not.toContain("chat.whatsapp.com");
  });
});

describe("admin event settings API", () => {
  it("is limited to ADMIN/DEVELOPER sessions", async () => {
    const { app } = setup();
    expect((await request(app).get("/api/v1/admin/event-settings")).status).toBe(401);
    const scanner = await login(app, "scanner@example.test");
    expect((await scanner.agent.get("/api/v1/admin/event-settings")).status).toBe(403);
    const admin = await login(app, "admin@example.test");
    const response = await admin.agent.get("/api/v1/admin/event-settings");
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("validates category input, saves it and audits old/new values", async () => {
    const { app, audit } = setup();
    const { agent, csrf } = await login(app, "admin@example.test");
    const path = `/api/v1/admin/event-settings/categories/${CATEGORY.id}`;
    for (const bad of [{ priceIdr: -1 }, { priceIdr: 1.5 }, { quota: "10" }, { title: "" }, { teamSize: 1 }]) {
      expect((await agent.patch(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ ...UPDATE, ...bad })).status).toBe(422);
    }
    expect((await agent.patch(path).set("Origin", ORIGIN).send(UPDATE)).status).toBe(403);
    const saved = await agent.patch(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send(UPDATE);
    expect(saved.status).toBe(200);
    expect((saved.body as { data: AdminCategoryView }).data).toMatchObject({ priceIdr: 350000, quota: 16, active: true });
    const entry = audit.entries.find((item) => item.eventType === "CATEGORY_UPDATED");
    expect(entry?.oldValues).toMatchObject({ priceIdr: 0, active: false });
    expect(entry?.newValues).toMatchObject({ priceIdr: 350000, active: true });
  });

  it("validates and saves the schedule (placeholder until confirmed) with an audit entry", async () => {
    const { app, audit } = setup();
    const { agent, csrf } = await login(app, "admin@example.test");
    const path = "/api/v1/admin/event-settings/schedule";
    const body = { title: "BREAK THE COURT: VOLUME 1", startsAt: "2026-12-12T15:00:00+07:00", endsAt: "2026-12-12T21:00:00+07:00", venue: "", technicalMeetingAt: null, confirmed: false, expectedUpdatedAt: "2026-12-06T10:00:00.000Z" };
    for (const bad of [{ startsAt: "12 Desember" }, { endsAt: "2026-12-12T14:00:00+07:00" }, { startsAt: null }, { startsAt: null, endsAt: null, confirmed: true }, { venue: "x".repeat(121) }, { title: "ab" }]) {
      expect((await agent.patch(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ ...body, ...bad })).status).toBe(422);
    }
    const saved = await agent.patch(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send(body);
    expect(saved.status).toBe(200);
    expect((saved.body as { data: AdminEventSettingsView }).data.event.schedule).toMatchObject({ startsAt: body.startsAt, venue: null, confirmed: false });
    expect(audit.entries.find((item) => item.eventType === "EVENT_SCHEDULE_UPDATED")).toMatchObject({ oldValues: { title: "Demo", startsAt: null }, newValues: { title: body.title, startsAt: body.startsAt } });
    expect((saved.body as { data: AdminEventSettingsView }).data.event.title).toBe(body.title);
    // The schedule is public even while the event is still a draft (prices/quotas stay hidden).
    expect((await request(app).get("/api/v1/public/event")).body).toMatchObject({ data: { published: false, schedule: { startsAt: body.startsAt } } });
  });

  it("saves shared benefits and the tournament prize, exposing the prize on the tournament only", async () => {
    const { app, audit, settings } = setup();
    const { agent, csrf } = await login(app, "admin@example.test");
    const path = "/api/v1/admin/event-settings/extras";
    const body = { benefits: [{ label: "Free Snack & Drink", quantity: 1 }], tournamentPrize: "Rp1.500.000 + medali", expectedUpdatedAt: "2026-12-06T10:00:00.000Z" };
    for (const bad of [{ benefits: [{ label: "x", quantity: 1 }] }, { tournamentPrize: "x".repeat(121) }, { expectedUpdatedAt: "kemarin" }]) {
      expect((await agent.patch(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ ...body, ...bad })).status).toBe(422);
    }
    expect((await agent.patch(path).set("Origin", ORIGIN).send(body)).status).toBe(403);
    const saved = await agent.patch(path).set("Origin", ORIGIN).set("x-csrf-token", csrf).send(body);
    expect(saved.status).toBe(200);
    expect((saved.body as { data: AdminEventSettingsView }).data.event).toMatchObject({ tournamentPrize: "Rp1.500.000 + medali", benefits: body.benefits });
    expect(audit.entries.find((item) => item.eventType === "EVENT_EXTRAS_UPDATED")).toMatchObject({
      oldValues: { benefits: [], tournamentPrize: "" },
      newValues: { tournamentPrize: "Rp1.500.000 + medali" }
    });

    settings.status = "PUBLISHED";
    const view = await settings.read();
    const publicView = toPublicView({ ...view, categories: [...view.categories, { ...view.categories[0]!, type: "FUN_MATCH", prize: null }] });
    expect(publicView.published && publicView.categories.map((category) => [category.type, category.prize, category.benefits.length])).toEqual([
      ["TOURNAMENT", "Rp1.500.000 + medali", 1],
      ["FUN_MATCH", null, 1]
    ]);
  });

  it("changes the event status with an audit entry", async () => {
    const { app, audit } = setup();
    const { agent, csrf } = await login(app, "admin@example.test");
    const response = await agent.patch("/api/v1/admin/event-settings/event").set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ status: "PUBLISHED", expectedUpdatedAt: "2026-12-06T10:00:00.000Z" });
    expect(response.status).toBe(200);
    expect((response.body as { data: AdminEventSettingsView }).data.event.status).toBe("PUBLISHED");
    expect(audit.entries.find((item) => item.eventType === "EVENT_STATUS_CHANGED")).toMatchObject({ oldValues: { status: "DRAFT" }, newValues: { status: "PUBLISHED" } });
    expect((await agent.patch("/api/v1/admin/event-settings/event").set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ status: "LIVE", expectedUpdatedAt: "2026-12-06T10:00:00.000Z" })).status).toBe(422);
  });
});
