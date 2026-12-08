import express from "express";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin-auth-http.js";
import { MemoryAuditRecorder } from "../src/auth/audit.js";
import { AuthService } from "../src/auth/auth-service.js";
import { hashPassword } from "../src/auth/password.js";
import { readConfig } from "../src/config.js";
import { errorHandler } from "../src/http/error-handler.js";
import { MemoryAuthRepository } from "./support/memory-auth.js";

const SECRET = "test-only-secret-that-is-longer-than-32-characters";
const ORIGIN = "http://localhost:3001";
const PASSWORD = "correct horse battery staple";
const DEV_PASSWORD = "separate developer secret";
let passwordHash = "";
let devPasswordHash = "";

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  devPasswordHash = await hashPassword(DEV_PASSWORD);
});

const PAYMENT_VIEW = {
  event: { slug: "hipmi-padel-demo", title: "Demo", status: "DRAFT" },
  activeMode: "MANUAL" as const,
  midtransReady: false,
  version: 1,
  updatedAt: "2026-12-06T00:00:00.000Z",
  updatedBy: null,
  pendingByProvider: { MANUAL: 0, MIDTRANS: 0 },
  changeAvailable: false as const,
  manualBank: null,
  manualQris: null
};

interface Body {
  data?: { csrfToken: string; admin: { role: string; email: string }; expiresAt: string };
  error?: { code: string; message: string };
}

function setup(options: { now?: () => Date } = {}) {
  const repository = new MemoryAuthRepository();
  repository.addAdmin("admin@example.test", passwordHash, "ADMIN");
  repository.addAdmin("dev@example.test", passwordHash, "DEVELOPER", true, devPasswordHash);
  const audit = new MemoryAuditRecorder();
  const authService = new AuthService({
    repository,
    sessionSecret: SECRET,
    ...(options.now ? { now: options.now } : {})
  });
  const app = createApp(readConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: ORIGIN }), {
    auth: { authService, audit, sessionSecret: SECRET },
    paymentSettings: { read: () => Promise.resolve(PAYMENT_VIEW) }
  });
  return { app, audit, repository, authService };
}

function cookieHeader(response: request.Response): string[] {
  const raw = response.headers["set-cookie"] as unknown;
  return Array.isArray(raw) ? (raw as string[]) : [];
}

describe("admin auth HTTP", () => {
  it("logs in with an HttpOnly SameSite=Strict cookie and returns a CSRF token", async () => {
    const { app, audit } = setup();
    const response = await request(app)
      .post("/api/v1/admin/auth/login")
      .set("Origin", ORIGIN)
      .send({ email: "Admin@Example.test", password: PASSWORD });

    const body = response.body as Body;
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(body.data?.admin).toMatchObject({ email: "admin@example.test", role: "ADMIN" });
    expect(body.data?.csrfToken).toBeTruthy();
    const cookie = cookieHeader(response).find((value) => value.startsWith("hipmi_admin="));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\//);
    expect(audit.entries.map((entry) => entry.eventType)).toEqual(["ADMIN_LOGIN_SUCCEEDED"]);
  });

  it("rejects wrong passwords generically and audits without credentials", async () => {
    const { app, audit } = setup();
    const response = await request(app)
      .post("/api/v1/admin/auth/login")
      .send({ email: "admin@example.test", password: "wrong-secret-value" });

    expect(response.status).toBe(401);
    expect((response.body as Body).error?.code).toBe("INVALID_CREDENTIALS");
    expect(cookieHeader(response)).toHaveLength(0);
    expect(audit.entries[0]?.eventType).toBe("ADMIN_LOGIN_FAILED");
    const serialized = JSON.stringify(audit.entries);
    expect(serialized).not.toContain("wrong-secret-value");
    expect(serialized).not.toContain("admin@example.test");
  });

  it("returns the same error for unknown accounts", async () => {
    const { app } = setup();
    const response = await request(app)
      .post("/api/v1/admin/auth/login")
      .send({ email: "nobody@example.test", password: PASSWORD });
    expect(response.status).toBe(401);
    expect((response.body as Body).error?.code).toBe("INVALID_CREDENTIALS");
  });

  it("validates the login payload", async () => {
    const { app } = setup();
    const response = await request(app).post("/api/v1/admin/auth/login").send({ email: "x", password: "" });
    expect(response.status).toBe(422);
  });

  it("rate limits repeated failures, even when the next password is correct", async () => {
    const { app, audit } = setup();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await request(app)
        .post("/api/v1/admin/auth/login")
        .send({ email: "admin@example.test", password: `wrong-${attempt}` });
      expect(failed.status).toBe(401);
    }
    const blocked = await request(app)
      .post("/api/v1/admin/auth/login")
      .send({ email: "admin@example.test", password: PASSWORD });

    expect(blocked.status).toBe(429);
    expect((blocked.body as Body).error?.code).toBe("RATE_LIMITED");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    expect(cookieHeader(blocked)).toHaveLength(0);
    expect(audit.entries.at(-1)?.eventType).toBe("ADMIN_LOGIN_RATE_LIMITED");
  });

  it("rejects cross-origin state-changing requests", async () => {
    const { app } = setup();
    const response = await request(app)
      .post("/api/v1/admin/auth/login")
      .set("Origin", "https://evil.example")
      .send({ email: "admin@example.test", password: PASSWORD });
    expect(response.status).toBe(403);
    expect((response.body as Body).error?.code).toBe("ORIGIN_REJECTED");
  });

  it("requires authentication for the session endpoint", async () => {
    const { app } = setup();
    const response = await request(app).get("/api/v1/admin/auth/session");
    expect(response.status).toBe(401);
    expect((response.body as Body).error?.code).toBe("UNAUTHENTICATED");
  });

  it("restores the session and CSRF token from the cookie", async () => {
    const { app } = setup();
    const agent = request.agent(app);
    const login = await agent.post("/api/v1/admin/auth/login").send({ email: "admin@example.test", password: PASSWORD });
    const session = await agent.get("/api/v1/admin/auth/session");

    expect(session.status).toBe(200);
    expect(session.headers["cache-control"]).toBe("no-store");
    expect((session.body as Body).data?.csrfToken).toBe((login.body as Body).data?.csrfToken);
  });

  it("requires a CSRF token to log out and revokes the session", async () => {
    const { app, audit } = setup();
    const agent = request.agent(app);
    const login = await agent.post("/api/v1/admin/auth/login").send({ email: "admin@example.test", password: PASSWORD });
    const csrfToken = (login.body as Body).data?.csrfToken ?? "";

    const missing = await agent.post("/api/v1/admin/auth/logout");
    expect(missing.status).toBe(403);
    expect((missing.body as Body).error?.code).toBe("CSRF_INVALID");

    const forged = await agent.post("/api/v1/admin/auth/logout").set("x-csrf-token", "forged");
    expect(forged.status).toBe(403);

    const logout = await agent.post("/api/v1/admin/auth/logout").set("x-csrf-token", csrfToken);
    expect(logout.status).toBe(204);
    expect(cookieHeader(logout).some((value) => value.startsWith("hipmi_admin=;"))).toBe(true);
    expect(audit.entries.at(-1)?.eventType).toBe("ADMIN_LOGOUT");

    const after = await agent.get("/api/v1/admin/auth/session");
    expect(after.status).toBe(401);
  });

  it("treats an expired session cookie as anonymous and clears it", async () => {
    // Start from the real clock: supertest's cookie jar drops cookies whose Expires is in the real past.
    let now = new Date();
    const { app } = setup({ now: () => now });
    const agent = request.agent(app);
    await agent.post("/api/v1/admin/auth/login").send({ email: "admin@example.test", password: PASSWORD });
    now = new Date(now.getTime() + 9 * 60 * 60 * 1000);

    const response = await agent.get("/api/v1/admin/auth/session");
    expect(response.status).toBe(401);
    expect(cookieHeader(response).some((value) => value.startsWith("hipmi_admin=;"))).toBe(true);
  });
});

describe("requireAdmin RBAC", () => {
  function rbacApp() {
    const { authService } = setup();
    const audit = new MemoryAuditRecorder();
    const auth = createAdminAuth({
      authService,
      audit,
      sessionSecret: SECRET,
      frontendOrigin: ORIGIN,
      secureCookies: false
    });
    const app = express();
    app.use(express.json());
    app.use(auth.loadSession);
    app.use("/auth", auth.router);
    app.get("/developer-only", auth.requireAdmin("DEVELOPER"), (_request, response) => {
      response.json({ data: { ok: true } });
    });
    app.use(errorHandler);
    return { app, audit };
  }

  it("rejects anonymous, rejects wrong role with audit, accepts the right role", async () => {
    const { app, audit } = rbacApp();
    expect((await request(app).get("/developer-only")).status).toBe(401);

    const admin = request.agent(app);
    await admin.post("/auth/login").send({ email: "admin@example.test", password: PASSWORD });
    const denied = await admin.get("/developer-only");
    expect(denied.status).toBe(403);
    expect((denied.body as Body).error?.code).toBe("FORBIDDEN");
    expect(audit.entries.some((entry) => entry.eventType === "AUTHZ_DENIED")).toBe(true);

    // A DEVELOPER account using its normal password only gets an ADMIN session (least privilege).
    const developerNormal = request.agent(app);
    await developerNormal.post("/auth/login").send({ email: "dev@example.test", password: PASSWORD });
    expect((await developerNormal.get("/developer-only")).status).toBe(403);

    const developer = request.agent(app);
    await developer.post("/auth/login").send({ email: "dev@example.test", password: DEV_PASSWORD });
    expect((await developer.get("/developer-only")).status).toBe(200);
  });
});

describe("one account, two passwords", () => {
  it("normal password opens an ADMIN session, developer credential opens a DEVELOPER session", async () => {
    const { app, audit } = setup();
    const normal = await request(app).post("/api/v1/admin/auth/login").send({ email: "dev@example.test", password: PASSWORD });
    expect(normal.status).toBe(200);
    expect((normal.body as Body).data?.admin.role).toBe("ADMIN");

    const dev = await request(app).post("/api/v1/admin/auth/login").send({ email: "dev@example.test", password: DEV_PASSWORD });
    expect(dev.status).toBe(200);
    expect((dev.body as Body).data?.admin.role).toBe("DEVELOPER");

    const success = audit.entries.filter((entry) => entry.eventType === "ADMIN_LOGIN_SUCCEEDED").map((entry) => entry.newValues);
    expect(success).toEqual([
      { sessionRole: "ADMIN", accountRole: "DEVELOPER" },
      { sessionRole: "DEVELOPER", accountRole: "DEVELOPER" }
    ]);
  });

  it("the developer password never works for an account without the DEVELOPER role", async () => {
    const { app } = setup();
    const response = await request(app).post("/api/v1/admin/auth/login").send({ email: "admin@example.test", password: DEV_PASSWORD });
    expect(response.status).toBe(401);
  });

  it("session endpoint reports the session role, not the account role", async () => {
    const { app } = setup();
    const agent = request.agent(app);
    await agent.post("/api/v1/admin/auth/login").send({ email: "dev@example.test", password: PASSWORD });
    expect(((await agent.get("/api/v1/admin/auth/session")).body as Body).data?.admin.role).toBe("ADMIN");
  });
});

describe("GET /api/v1/admin/settings/payment", () => {
  it("is developer-only: anonymous 401, ADMIN session 403 (audited), DEVELOPER session 200", async () => {
    const { app, audit } = setup();
    expect((await request(app).get("/api/v1/admin/settings/payment")).status).toBe(401);

    const admin = request.agent(app);
    await admin.post("/api/v1/admin/auth/login").send({ email: "dev@example.test", password: PASSWORD });
    const denied = await admin.get("/api/v1/admin/settings/payment");
    expect(denied.status).toBe(403);
    expect(audit.entries.at(-1)).toMatchObject({ eventType: "AUTHZ_DENIED", entityId: "GET /api/v1/admin/settings/payment/" });

    const developer = request.agent(app);
    await developer.post("/api/v1/admin/auth/login").send({ email: "dev@example.test", password: DEV_PASSWORD });
    const allowed = await developer.get("/api/v1/admin/settings/payment");
    expect(allowed.status).toBe(200);
    expect(allowed.headers["cache-control"]).toBe("no-store");
    expect((allowed.body as { data: unknown }).data).toEqual(PAYMENT_VIEW);
  });
});
