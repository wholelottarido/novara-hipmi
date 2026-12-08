import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MemoryAuditRecorder } from "../src/auth/audit.js";
import { AuthService } from "../src/auth/auth-service.js";
import { hashPassword } from "../src/auth/password.js";
import { hashSessionToken } from "../src/auth/session-crypto.js";
import { readConfig } from "../src/config.js";
import { PAYMENT_MODE_SCOPE, StepUpService } from "../src/modules/step-up/step-up.js";
import { FailureLimiter } from "../src/auth/rate-limiter.js";
import { MemoryAuthRepository } from "./support/memory-auth.js";
import { MemoryStepUpRepository } from "./support/memory-step-up.js";

const SECRET = "test-only-secret-that-is-longer-than-32-characters";
const ORIGIN = "http://localhost:3001";
const PASSWORD = "account password one";
const DEV_PASSWORD = "developer password two";
const IP = "ip-hash-a";
let passwordHash = "";
let devPasswordHash = "";

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  devPasswordHash = await hashPassword(DEV_PASSWORD);
});

describe("StepUpService", () => {
  function service(now = { value: new Date("2026-12-06T10:00:00Z") }) {
    const repository = new MemoryStepUpRepository();
    repository.setDeveloperPassword("dev-1", devPasswordHash);
    return { repository, now, stepUp: new StepUpService({ repository, now: () => now.value }) };
  }

  it("issues a 5-minute grant and stores only the token hash", async () => {
    const { stepUp, repository } = service();
    const grant = await stepUp.reauthenticate({ adminId: "dev-1", password: DEV_PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: IP });
    expect(grant.expiresAt.toISOString()).toBe("2026-12-06T10:05:00.000Z");
    expect(grant.grantToken.length).toBeGreaterThanOrEqual(43);
    expect(repository.grants).toHaveLength(1);
    expect(repository.grants[0]?.tokenHash).toBe(hashSessionToken(grant.grantToken));
    expect(JSON.stringify(repository.grants)).not.toContain(grant.grantToken);
  });

  it("rejects a wrong password and accounts without a developer credential", async () => {
    const { stepUp } = service();
    await expect(stepUp.reauthenticate({ adminId: "dev-1", password: PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: IP })).rejects.toMatchObject({ code: "REAUTH_INVALID", status: 401 });
    await expect(stepUp.reauthenticate({ adminId: "nobody", password: DEV_PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: IP })).rejects.toMatchObject({ code: "REAUTH_INVALID" });
  });

  it("consumes a grant once; a replay is rejected", async () => {
    const { stepUp } = service();
    const { grantToken } = await stepUp.reauthenticate({ adminId: "dev-1", password: DEV_PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: IP });
    await expect(stepUp.consume({ adminId: "dev-1", grantToken, scope: PAYMENT_MODE_SCOPE, ipHash: IP })).resolves.toBeUndefined();
    await expect(stepUp.consume({ adminId: "dev-1", grantToken, scope: PAYMENT_MODE_SCOPE, ipHash: IP })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED", status: 403 });
  });

  it("rejects an expired grant", async () => {
    const { stepUp, now } = service();
    const { grantToken } = await stepUp.reauthenticate({ adminId: "dev-1", password: DEV_PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: IP });
    now.value = new Date("2026-12-06T10:05:00Z");
    await expect(stepUp.consume({ adminId: "dev-1", grantToken, scope: PAYMENT_MODE_SCOPE, ipHash: IP })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
  });

  it("rejects missing, foreign-account, other-IP and superseded grants", async () => {
    const { stepUp, repository } = service();
    repository.setDeveloperPassword("dev-2", devPasswordHash);
    const first = await stepUp.reauthenticate({ adminId: "dev-1", password: DEV_PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: IP });
    await expect(stepUp.consume({ adminId: "dev-1", grantToken: undefined, scope: PAYMENT_MODE_SCOPE, ipHash: IP })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    await expect(stepUp.consume({ adminId: "dev-2", grantToken: first.grantToken, scope: PAYMENT_MODE_SCOPE, ipHash: IP })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    await expect(stepUp.consume({ adminId: "dev-1", grantToken: first.grantToken, scope: PAYMENT_MODE_SCOPE, ipHash: "ip-hash-b" })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    const second = await stepUp.reauthenticate({ adminId: "dev-1", password: DEV_PASSWORD, scope: PAYMENT_MODE_SCOPE, ipHash: IP });
    await expect(stepUp.consume({ adminId: "dev-1", grantToken: first.grantToken, scope: PAYMENT_MODE_SCOPE, ipHash: IP })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    await expect(stepUp.consume({ adminId: "dev-1", grantToken: second.grantToken, scope: PAYMENT_MODE_SCOPE, ipHash: IP })).resolves.toBeUndefined();
  });
});

describe("POST /api/v1/admin/settings/payment/reauth", () => {
  const PATH = "/api/v1/admin/settings/payment/reauth";

  function setup() {
    const repository = new MemoryAuthRepository();
    repository.addAdmin("admin@example.test", passwordHash, "ADMIN");
    const dev = repository.addAdmin("dev@example.test", passwordHash, "DEVELOPER", true, devPasswordHash);
    const stepUpRepository = new MemoryStepUpRepository();
    stepUpRepository.setDeveloperPassword(dev.id, devPasswordHash);
    const audit = new MemoryAuditRecorder();
    const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
      auth: { authService: new AuthService({ repository, sessionSecret: SECRET }), audit, sessionSecret: SECRET },
      stepUp: {
        service: new StepUpService({ repository: stepUpRepository }),
        accountLimiter: new FailureLimiter({ maxFailures: 3, windowMs: 60_000 }),
        ipLimiter: new FailureLimiter({ maxFailures: 10, windowMs: 60_000 })
      }
    });
    return { app, audit, stepUpRepository };
  }

  async function login(agent: ReturnType<typeof request.agent>, email: string, password: string) {
    const response = await agent.post("/api/v1/admin/auth/login").set("Origin", ORIGIN).send({ email, password });
    return (response.body as { data: { csrfToken: string } }).data.csrfToken;
  }

  it("issues a grant to a DEVELOPER session with the right password (no-store, audited without secrets)", async () => {
    const { app, audit, stepUpRepository } = setup();
    const agent = request.agent(app);
    const csrf = await login(agent, "dev@example.test", DEV_PASSWORD);
    const response = await agent.post(PATH).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ password: DEV_PASSWORD });
    const body = response.body as { data: { grantToken: string; scope: string; expiresAt: string } };
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(body.data.scope).toBe("payment-mode:change");
    expect(stepUpRepository.grants).toHaveLength(1);
    expect(audit.entries.map((entry) => entry.eventType)).toContain("STEP_UP_GRANTED");
    const serialized = JSON.stringify(audit.entries);
    expect(serialized).not.toContain(DEV_PASSWORD);
    expect(serialized).not.toContain(body.data.grantToken);
  });

  it("rejects a wrong password with 401 and audits the failure", async () => {
    const { app, audit } = setup();
    const agent = request.agent(app);
    const csrf = await login(agent, "dev@example.test", DEV_PASSWORD);
    const response = await agent.post(PATH).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ password: PASSWORD });
    expect(response.status).toBe(401);
    expect((response.body as { error: { code: string } }).error.code).toBe("REAUTH_INVALID");
    expect(audit.entries.map((entry) => entry.eventType)).toContain("STEP_UP_FAILED");
    expect(JSON.stringify(audit.entries)).not.toContain(PASSWORD);
  });

  it("rate limits repeated failures, even when the next password is correct", async () => {
    const { app, audit } = setup();
    const agent = request.agent(app);
    const csrf = await login(agent, "dev@example.test", DEV_PASSWORD);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await agent.post(PATH).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ password: "wrong" });
    }
    const blocked = await agent.post(PATH).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ password: DEV_PASSWORD });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    expect(audit.entries.map((entry) => entry.eventType)).toContain("STEP_UP_RATE_LIMITED");
  });

  it("rejects anonymous (401), ADMIN sessions (403, also for DEVELOPER accounts), missing CSRF and cross-origin", async () => {
    const { app } = setup();
    expect((await request(app).post(PATH).set("Origin", ORIGIN).send({ password: DEV_PASSWORD })).status).toBe(401);

    const admin = request.agent(app);
    const adminCsrf = await login(admin, "admin@example.test", PASSWORD);
    expect((await admin.post(PATH).set("Origin", ORIGIN).set("x-csrf-token", adminCsrf).send({ password: DEV_PASSWORD })).status).toBe(403);

    const devAsAdmin = request.agent(app);
    const devAdminCsrf = await login(devAsAdmin, "dev@example.test", PASSWORD);
    expect((await devAsAdmin.post(PATH).set("Origin", ORIGIN).set("x-csrf-token", devAdminCsrf).send({ password: DEV_PASSWORD })).status).toBe(403);

    const dev = request.agent(app);
    await login(dev, "dev@example.test", DEV_PASSWORD);
    const noCsrf = await dev.post(PATH).set("Origin", ORIGIN).send({ password: DEV_PASSWORD });
    expect((noCsrf.body as { error: { code: string } }).error.code).toBe("CSRF_INVALID");
    expect((await dev.post(PATH).set("Origin", "https://evil.example").send({ password: DEV_PASSWORD })).status).toBe(403);
  });

  it("validates the payload", async () => {
    const { app } = setup();
    const agent = request.agent(app);
    const csrf = await login(agent, "dev@example.test", DEV_PASSWORD);
    expect((await agent.post(PATH).set("Origin", ORIGIN).set("x-csrf-token", csrf).send({})).status).toBe(422);
  });
});
