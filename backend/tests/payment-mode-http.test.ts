import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MemoryAuditRecorder } from "../src/auth/audit.js";
import { AuthService } from "../src/auth/auth-service.js";
import { hashPassword } from "../src/auth/password.js";
import { readConfig } from "../src/config.js";
import { AppError } from "../src/http/app-error.js";
import type { ManualBankChangeInput, ManualQrisChangeInput, PaymentModeChangeInput, PaymentModeWriter } from "../src/modules/payment-settings/payment-settings.js";
import { MemoryAuthRepository } from "./support/memory-auth.js";

const SECRET = "test-only-secret-that-is-longer-than-32-characters";
const ORIGIN = "http://localhost:3001";
const PASSWORD = "account password one";
const DEV_PASSWORD = "developer password two";
const PATH = "/api/v1/admin/settings/payment";
const BODY = { activeMode: "MIDTRANS", expectedVersion: 1, reason: "Merchant sudah terverifikasi" };
let passwordHash = "";
let devPasswordHash = "";

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  devPasswordHash = await hashPassword(DEV_PASSWORD);
});

class FakeWriter implements PaymentModeWriter {
  readonly calls: PaymentModeChangeInput[] = [];
  readonly bankCalls: ManualBankChangeInput[] = [];
  readonly qrisCalls: ManualQrisChangeInput[] = [];
  updateQris(input: ManualQrisChangeInput) {
    this.qrisCalls.push(input);
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve({ version: input.expectedVersion + 1, qris: input.image ? { merchantName: input.image.merchantName, updatedAt: "2026-12-07T00:00:00.000Z" } : null });
  }
  updateBank(input: ManualBankChangeInput) {
    this.bankCalls.push(input);
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve({ version: input.expectedVersion + 1, bank: input.bank });
  }
  failWith: AppError | null = null;
  change(input: PaymentModeChangeInput) {
    this.calls.push(input);
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve({ from: "MANUAL" as const, to: input.activeMode, version: input.expectedVersion + 1 });
  }
}

function setup() {
  const repository = new MemoryAuthRepository();
  repository.addAdmin("admin@example.test", passwordHash, "ADMIN");
  repository.addAdmin("dev@example.test", passwordHash, "DEVELOPER", true, devPasswordHash);
  const audit = new MemoryAuditRecorder();
  const writer = new FakeWriter();
  const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
    auth: { authService: new AuthService({ repository, sessionSecret: SECRET }), audit, sessionSecret: SECRET },
    paymentSettings: {
      read: () =>
        Promise.resolve({
          event: { slug: "demo", title: "Demo", status: "DRAFT" },
          activeMode: "MANUAL" as const,
          midtransReady: false,
          version: 1,
          updatedAt: "2026-12-06T00:00:00.000Z",
          updatedBy: null,
          pendingByProvider: { MANUAL: 0, MIDTRANS: 0 },
          changeAvailable: true,
          manualBank: null,
          manualQris: null
        })
    },
    paymentModeWriter: writer
  });
  return { app, audit, writer };
}

async function login(agent: ReturnType<typeof request.agent>, email: string, password: string) {
  const response = await agent.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email, password });
  return (response.body as { data: { csrfToken: string } }).data.csrfToken;
}

describe("PATCH /api/v1/admin/settings/payment", () => {
  it("passes the developer, IP hash and step-up header to the writer and returns the new mode", async () => {
    const { app, writer } = setup();
    const agent = request.agent(app);
    const csrf = await login(agent, "dev@example.test", DEV_PASSWORD);
    const response = await agent.patch(PATH).set("Origin", ORIGIN).set("x-csrf-token", csrf).set("x-step-up-token", "grant-token-value").send(BODY);
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).toEqual({ data: { activeMode: "MIDTRANS", previousMode: "MANUAL", version: 2 } });
    expect(writer.calls[0]).toMatchObject({ grantToken: "grant-token-value", activeMode: "MIDTRANS", expectedVersion: 1, reason: BODY.reason });
    expect(writer.calls[0]?.ipHash).toMatch(/^[0-9a-f]{32}$/);
  });

  it("GET reports that changes are available", async () => {
    const { app } = setup();
    const agent = request.agent(app);
    await login(agent, "dev@example.test", DEV_PASSWORD);
    expect(((await agent.get(PATH)).body as { data: { changeAvailable: boolean } }).data.changeAvailable).toBe(true);
  });

  it("rejects anonymous, ADMIN sessions, missing CSRF and invalid bodies before reaching the writer", async () => {
    const { app, writer } = setup();
    expect((await request(app).patch(PATH).set("Origin", ORIGIN).send(BODY)).status).toBe(401);

    const admin = request.agent(app);
    const adminCsrf = await login(admin, "dev@example.test", PASSWORD); // DEVELOPER account, normal password = ADMIN session
    expect((await admin.patch(PATH).set("Origin", ORIGIN).set("x-csrf-token", adminCsrf).set("x-step-up-token", "x").send(BODY)).status).toBe(403);

    const dev = request.agent(app);
    const csrf = await login(dev, "dev@example.test", DEV_PASSWORD);
    expect((await dev.patch(PATH).set("Origin", ORIGIN).set("x-step-up-token", "x").send(BODY)).status).toBe(403);
    const short = await dev.patch(PATH).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ ...BODY, reason: "singkat" });
    expect(short.status).toBe(422);
    expect((await dev.patch(PATH).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ ...BODY, activeMode: "CASH" })).status).toBe(422);
    expect(writer.calls).toHaveLength(0);
  });

  it("maps writer rejections to their status and audits them without secrets", async () => {
    const { app, audit, writer } = setup();
    const agent = request.agent(app);
    const csrf = await login(agent, "dev@example.test", DEV_PASSWORD);
    for (const [status, code] of [[403, "STEP_UP_REQUIRED"], [409, "VERSION_CONFLICT"], [409, "MIDTRANS_NOT_READY"]] as const) {
      writer.failWith = new AppError({ status, code, message: code });
      const response = await agent.patch(PATH).set("Origin", ORIGIN).set("x-csrf-token", csrf).set("x-step-up-token", "secret-grant").send(BODY);
      expect(response.status).toBe(status);
      expect((response.body as { error: { code: string } }).error.code).toBe(code);
    }
    const rejected = audit.entries.filter((entry) => entry.eventType === "PAYMENT_MODE_CHANGE_REJECTED");
    expect(rejected.map((entry) => entry.reason)).toEqual(["STEP_UP_REQUIRED", "VERSION_CONFLICT", "MIDTRANS_NOT_READY"]);
    expect(JSON.stringify(audit.entries)).not.toContain("secret-grant");
  });

  it("PUT /bank: DEVELOPER only, validated, passes the step-up header, audits rejections", async () => {
    const { app, audit, writer } = setup();
    const bank = { bankName: "Bank Uji", accountNumber: "1234 5678 90", accountHolder: "Panitia Uji", expectedVersion: 1 };
    const admin = request.agent(app);
    const adminCsrf = await login(admin, "dev@example.test", PASSWORD);
    expect((await admin.put(`${PATH}/bank`).set("Origin", ORIGIN).set("x-csrf-token", adminCsrf).send(bank)).status).toBe(403);

    const dev = request.agent(app);
    const csrf = await login(dev, "dev@example.test", DEV_PASSWORD);
    expect((await dev.put(`${PATH}/bank`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ ...bank, accountNumber: "abc" })).status).toBe(422);
    const ok = await dev.put(`${PATH}/bank`).set("Origin", ORIGIN).set("x-csrf-token", csrf).set("x-step-up-token", "bank-grant").send(bank);
    expect(ok.status).toBe(200);
    expect(writer.bankCalls[0]).toMatchObject({ grantToken: "bank-grant", expectedVersion: 1, bank: { bankName: "Bank Uji", accountNumber: "1234 5678 90", accountHolder: "Panitia Uji", notes: "" } });

    writer.failWith = new AppError({ status: 403, code: "STEP_UP_REQUIRED", message: "x" });
    expect((await dev.put(`${PATH}/bank`).set("Origin", ORIGIN).set("x-csrf-token", csrf).send(bank)).status).toBe(403);
    expect(audit.entries.find((entry) => entry.eventType === "PAYMENT_BANK_CHANGE_REJECTED")?.reason).toBe("STEP_UP_REQUIRED");
  });
});
