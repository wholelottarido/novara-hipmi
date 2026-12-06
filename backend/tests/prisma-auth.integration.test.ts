import "dotenv/config";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/auth/auth-service.js";
import { hashPassword } from "../src/auth/password.js";
import { PrismaAuditRecorder, PrismaAuthRepository } from "../src/auth/prisma-auth-repository.js";
import { readConfig } from "../src/config.js";
import { createPrismaClient, type Database } from "../src/infrastructure/prisma.js";

const url = process.env.TEST_DATABASE_URL;

function assertDisposableTarget(connectionString: string) {
  const target = new URL(connectionString);
  if (!["127.0.0.1", "localhost"].includes(target.hostname) || target.port !== "5433" || !target.pathname.endsWith("_test")) {
    throw new Error("Integration test ditolak: TEST_DATABASE_URL harus database *_test lokal pada port 5433.");
  }
}

const SECRET = "integration-test-secret-longer-than-32-characters";
const EMAIL = `it-${Date.now()}@example.test`;
const PASSWORD = "integration-password-123";

describe.skipIf(!url)("admin auth against PostgreSQL (test database)", () => {
  let db: Database;
  let adminId = "";

  beforeAll(async () => {
    assertDisposableTarget(url as string);
    db = createPrismaClient(url as string);
    const admin = await db.adminUser.create({
      data: { email: EMAIL, passwordHash: await hashPassword(PASSWORD), role: "DEVELOPER" }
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
});
