import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type {
  AdminIdentity,
  AuthRepository,
  StoredAdminSession
} from "../src/auth/auth-service.js";
import { AuthService } from "../src/auth/auth-service.js";
import { hashPassword } from "../src/auth/password.js";
import { hashSessionToken, verifyCsrfToken } from "../src/auth/session-crypto.js";

const NOW = new Date("2026-12-06T05:00:00.000Z");
let passwordHash = "";

beforeAll(async () => {
  passwordHash = await hashPassword("correct horse battery staple");
});

class MemoryAuthRepository implements AuthRepository {
  admin: AdminIdentity | null = {
    id: randomUUID(),
    email: "admin@example.test",
    passwordHash: "",
    role: "ADMIN",
    isActive: true
  };

  sessions = new Map<string, StoredAdminSession>();

  findAdminByEmail(email: string) {
    return Promise.resolve(this.admin?.email === email ? this.admin : null);
  }

  createSession(input: {
    adminId: string;
    tokenHash: string;
    role: AdminIdentity["role"];
    expiresAt: Date;
    ipHash?: string;
    userAgent?: string;
  }) {
    const id = randomUUID();
    if (!this.admin || this.admin.id !== input.adminId) throw new Error("Admin fixture missing.");
    this.sessions.set(input.tokenHash, {
      id,
      admin: {
        id: this.admin.id,
        email: this.admin.email,
        role: input.role,
        isActive: this.admin.isActive
      },
      accountRole: this.admin.role,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      revokedAt: null
    });
    return Promise.resolve({ id });
  }

  findSessionByTokenHash(tokenHash: string) {
    return Promise.resolve(this.sessions.get(tokenHash) ?? null);
  }

  revokeSession(tokenHash: string, revokedAt: Date) {
    const session = this.sessions.get(tokenHash);
    if (!session) return Promise.resolve(false);
    session.revokedAt = revokedAt;
    return Promise.resolve(true);
  }
}

function fixture() {
  const repository = new MemoryAuthRepository();
  if (repository.admin) repository.admin.passwordHash = passwordHash;
  const service = new AuthService({
    repository,
    sessionSecret: "test-only-secret-that-is-longer-than-32-characters",
    now: () => NOW,
    sessionTtlMs: 60_000
  });
  return { repository, service };
}

describe("AuthService", () => {
  it("normalizes email and creates an opaque, hashed session", async () => {
    const { repository, service } = fixture();
    const result = await service.login({
      email: " ADMIN@EXAMPLE.TEST ",
      password: "correct horse battery staple"
    });

    expect(result.token).toHaveLength(43);
    expect(repository.sessions.has(hashSessionToken(result.token))).toBe(true);
    expect([...repository.sessions.keys()]).not.toContain(result.token);
    expect(verifyCsrfToken([...repository.sessions.values()][0]!.id, "test-only-secret-that-is-longer-than-32-characters", result.csrfToken)).toBe(true);
  });

  it("rejects a wrong password with a generic error", async () => {
    const { service } = fixture();
    await expect(service.login({ email: "admin@example.test", password: "wrong" })).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
      status: 401
    });
  });

  it("rejects inactive administrators", async () => {
    const { repository, service } = fixture();
    if (repository.admin) repository.admin.isActive = false;
    await expect(service.login({ email: "admin@example.test", password: "correct horse battery staple" })).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS"
    });
  });

  it("rejects expired sessions", async () => {
    const { repository } = fixture();
    const loginService = new AuthService({
      repository,
      sessionSecret: "test-only-secret-that-is-longer-than-32-characters",
      now: () => NOW,
      sessionTtlMs: 1
    });
    const result = await loginService.login({
      email: "admin@example.test",
      password: "correct horse battery staple"
    });
    const expiredService = new AuthService({
      repository,
      sessionSecret: "test-only-secret-that-is-longer-than-32-characters",
      now: () => new Date(NOW.getTime() + 2)
    });

    await expect(expiredService.authenticate(result.token)).rejects.toMatchObject({ code: "SESSION_INVALID" });
  });

  it("revokes a session on logout", async () => {
    const { service } = fixture();
    const result = await service.login({
      email: "admin@example.test",
      password: "correct horse battery staple"
    });
    await service.logout(result.token);
    await expect(service.authenticate(result.token)).rejects.toMatchObject({ code: "SESSION_INVALID" });
  });
});
