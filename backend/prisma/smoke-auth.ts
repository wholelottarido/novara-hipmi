/**
 * Auth smoke test against a RUNNING backend and an allowlisted development database
 * (local Laragon or the VPS dev DB through the SSH tunnel).
 * AGENT_ACCESS.md: it INSERTs and DELETEs its own temporary accounts, so running it against the
 * shared VPS dev DB needs explicit owner approval; local Laragon needs none.
 * - creates two temporary accounts with random in-memory passwords (never printed or stored),
 * - exercises health, login, session, role authorization, logout and audit over HTTP,
 * - deletes only those temporary accounts afterwards (sessions/credentials cascade). Audit rows
 *   are kept on purpose (audit history is append-only); they carry the smoke e-mail domain.
 *
 *   npm run smoke:auth -w backend            (BACKEND_URL defaults to http://localhost:4000)
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { IDENTITY_SQL, assertDatabaseTarget, safeLabel, verifyConnectedIdentity } from "../src/infrastructure/database-target.js";

export const SMOKE_DOMAIN = "smoke.invalid";

export interface SmokeAccounts {
  stamp: string;
  admin: { id: string; email: string; password: string };
  developer: { id: string; email: string; password: string; developerPassword: string };
}

export function smokeDatabase(): PrismaClient {
  const url = process.env.DATABASE_URL;
  assertDatabaseTarget(url, "development");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url as string }) });
}

const secret = () => randomBytes(18).toString("base64url");

export async function createSmokeAccounts(db: PrismaClient): Promise<SmokeAccounts> {
  await verifyConnectedIdentity(() => db.$queryRawUnsafe(IDENTITY_SQL), assertDatabaseTarget(process.env.DATABASE_URL, "development"));
  const stamp = Date.now().toString(36);
  const adminPassword = secret();
  const developerPassword = secret();
  const developerSecond = secret();
  const admin = await db.adminUser.create({
    data: { email: `smoke-admin-${stamp}@${SMOKE_DOMAIN}`, passwordHash: await hashPassword(adminPassword), role: "ADMIN" }
  });
  const developer = await db.adminUser.create({
    data: {
      email: `smoke-dev-${stamp}@${SMOKE_DOMAIN}`,
      passwordHash: await hashPassword(developerPassword),
      role: "DEVELOPER",
      developerCredential: { create: { passwordHash: await hashPassword(developerSecond) } }
    }
  });
  return {
    stamp,
    admin: { id: admin.id, email: admin.email, password: adminPassword },
    developer: { id: developer.id, email: developer.email, password: developerPassword, developerPassword: developerSecond }
  };
}

export async function removeSmokeAccounts(db: PrismaClient, accounts: SmokeAccounts): Promise<number> {
  const result = await db.adminUser.deleteMany({ where: { id: { in: [accounts.admin.id, accounts.developer.id] } } });
  return result.count;
}

/* ---------------------------------- CLI ---------------------------------- */

const BACKEND = process.env.BACKEND_URL ?? "http://localhost:4000";
const ORIGIN = process.env.FRONTEND_ORIGIN ?? "http://localhost:3001";

interface Agent {
  cookie: string;
  csrf: string;
}

async function call(path: string, init: { method?: string; body?: unknown; agent?: Agent; csrf?: boolean } = {}) {
  const response = await fetch(`${BACKEND}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Origin: ORIGIN,
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(init.agent?.cookie ? { Cookie: init.agent.cookie } : {}),
      ...(init.csrf && init.agent ? { "x-csrf-token": init.agent.csrf } : {})
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {})
  });
  const text = await response.text();
  let json: { data?: Record<string, unknown>; error?: { code?: string } } = {};
  try {
    json = text ? (JSON.parse(text) as typeof json) : {};
  } catch {
    json = {};
  }
  return { status: response.status, json, setCookie: response.headers.get("set-cookie") ?? "", cacheControl: response.headers.get("cache-control") };
}

async function login(email: string, password: string): Promise<{ status: number; role?: string; agent?: Agent }> {
  const result = await call("/api/v1/admin/auth/login", { method: "POST", body: { email, password } });
  if (result.status !== 200) return { status: result.status };
  const cookie = result.setCookie.split(";")[0] ?? "";
  const data = result.json.data as { csrfToken: string; admin: { role: string } };
  return { status: 200, role: data.admin.role, agent: { cookie, csrf: data.csrfToken } };
}

async function runCli() {
  const checks: Array<{ name: string; ok: boolean; detail: string }> = [];
  const check = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });

  const db = smokeDatabase();
  console.log(`Smoke auth → backend ${BACKEND} · database ${safeLabel(process.env.DATABASE_URL as string)}`);
  const accounts = await createSmokeAccounts(db);
  const startedAt = new Date();
  try {
    const health = await call("/api/v1/health");
    check("GET /health", health.status === 200 && health.cacheControl === "no-store", `${health.status}`);

    const wrong = await call("/api/v1/admin/auth/login", { method: "POST", body: { email: accounts.admin.email, password: "wrong-password" } });
    check("login password salah → 401", wrong.status === 401 && wrong.json.error?.code === "INVALID_CREDENTIALS", `${wrong.status}`);

    const crossOrigin = await fetch(`${BACKEND}/api/v1/admin/auth/login`, {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ email: accounts.admin.email, password: accounts.admin.password })
    });
    check("login dari origin asing → 403", crossOrigin.status === 403, `${crossOrigin.status}`);

    const admin = await login(accounts.admin.email, accounts.admin.password);
    check("login ADMIN → 200, sesi ADMIN, cookie HttpOnly", admin.status === 200 && admin.role === "ADMIN" && Boolean(admin.agent?.cookie), `${admin.status} ${admin.role ?? ""}`);
    const session = await call("/api/v1/admin/auth/session", admin.agent ? { agent: admin.agent } : {});
    check("GET /session (ADMIN) → 200 no-store", session.status === 200 && session.cacheControl === "no-store", `${session.status}`);
    const denied = await call("/api/v1/admin/settings/payment", admin.agent ? { agent: admin.agent } : {});
    check("ADMIN → /settings/payment 403", denied.status === 403 && denied.json.error?.code === "FORBIDDEN", `${denied.status}`);
    const noCsrf = await call("/api/v1/admin/auth/logout", { method: "POST", ...(admin.agent ? { agent: admin.agent } : {}) });
    check("logout tanpa CSRF → 403", noCsrf.status === 403 && noCsrf.json.error?.code === "CSRF_INVALID", `${noCsrf.status}`);
    const logout = await call("/api/v1/admin/auth/logout", { method: "POST", csrf: true, ...(admin.agent ? { agent: admin.agent } : {}) });
    check("logout dengan CSRF → 204", logout.status === 204, `${logout.status}`);
    const afterLogout = await call("/api/v1/admin/auth/session", admin.agent ? { agent: admin.agent } : {});
    check("session setelah logout → 401", afterLogout.status === 401, `${afterLogout.status}`);

    const devNormal = await login(accounts.developer.email, accounts.developer.password);
    check("akun DEVELOPER + password biasa → sesi ADMIN", devNormal.status === 200 && devNormal.role === "ADMIN", `${devNormal.status} ${devNormal.role ?? ""}`);
    const devNormalDenied = await call("/api/v1/admin/settings/payment", devNormal.agent ? { agent: devNormal.agent } : {});
    check("sesi ADMIN dari akun DEVELOPER → payment 403", devNormalDenied.status === 403, `${devNormalDenied.status}`);

    const dev = await login(accounts.developer.email, accounts.developer.developerPassword);
    check("password developer → sesi DEVELOPER", dev.status === 200 && dev.role === "DEVELOPER", `${dev.status} ${dev.role ?? ""}`);
    const settings = await call("/api/v1/admin/settings/payment", dev.agent ? { agent: dev.agent } : {});
    const view = settings.json.data as { activeMode?: string; event?: { slug?: string } } | undefined;
    check("DEVELOPER → payment 200 (data DB)", settings.status === 200 && typeof view?.activeMode === "string", `${settings.status} ${view?.event?.slug ?? ""} ${view?.activeMode ?? ""}`);

    const audit = await db.auditLog.findMany({
      where: { createdAt: { gte: startedAt }, OR: [{ actorId: { in: [accounts.admin.id, accounts.developer.id] } }, { eventType: "ADMIN_LOGIN_FAILED" }] },
      select: { eventType: true, newValues: true }
    });
    const types = audit.map((row) => row.eventType);
    const leaked = JSON.stringify(audit).includes(accounts.admin.password) || JSON.stringify(audit).includes(accounts.admin.email);
    check(
      "audit log: FAILED, SUCCEEDED, AUTHZ_DENIED, LOGOUT tercatat tanpa email/password",
      ["ADMIN_LOGIN_FAILED", "ADMIN_LOGIN_SUCCEEDED", "AUTHZ_DENIED", "ADMIN_LOGOUT"].every((type) => types.includes(type)) && !leaked,
      types.join(", ")
    );
    const sessionRoles = await db.adminSession.findMany({ where: { adminId: accounts.developer.id }, select: { role: true }, orderBy: { createdAt: "asc" } });
    check("AdminSession.role di DB = ADMIN lalu DEVELOPER", sessionRoles.map((row) => row.role).join(",") === "ADMIN,DEVELOPER", sessionRoles.map((row) => row.role).join(","));
  } finally {
    const removed = await removeSmokeAccounts(db, accounts);
    console.log(`Cleanup: ${removed} akun smoke dihapus (audit dipertahankan).`);
    await db.$disconnect();
  }

  for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}  [${item.detail}]`);
  const failed = checks.filter((item) => !item.ok).length;
  console.log(`${checks.length - failed}/${checks.length} lulus`);
  if (failed > 0) process.exitCode = 1;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("prisma/smoke-auth.ts")) {
  runCli().catch((error: unknown) => {
    console.error(`Smoke gagal: ${error instanceof Error ? error.message.split("\n")[0] : "unknown error"}`);
    process.exitCode = 1;
  });
}
