import { randomUUID } from "node:crypto";
import type {
  AdminIdentity,
  AdminRole,
  AuthRepository,
  StoredAdminSession
} from "../../src/auth/auth-service.js";

/** In-memory AuthRepository for DB-independent tests. Never used at runtime. */
export class MemoryAuthRepository implements AuthRepository {
  readonly admins = new Map<string, AdminIdentity>();
  readonly sessions = new Map<string, StoredAdminSession>();

  addAdmin(email: string, passwordHash: string, role: AdminRole, isActive = true, developerPasswordHash: string | null = null): AdminIdentity {
    const admin = { id: randomUUID(), email, passwordHash, developerPasswordHash, role, isActive };
    this.admins.set(email, admin);
    return admin;
  }

  findAdminByEmail(email: string) {
    return Promise.resolve(this.admins.get(email) ?? null);
  }

  createSession(input: { adminId: string; tokenHash: string; role: AdminRole; expiresAt: Date }) {
    const admin = [...this.admins.values()].find((candidate) => candidate.id === input.adminId);
    if (!admin) throw new Error("Admin fixture missing.");
    const id = randomUUID();
    this.sessions.set(input.tokenHash, {
      id,
      admin: { id: admin.id, email: admin.email, role: input.role, isActive: admin.isActive },
      accountRole: admin.role,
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
    if (!session || session.revokedAt) return Promise.resolve(false);
    session.revokedAt = revokedAt;
    return Promise.resolve(true);
  }
}
