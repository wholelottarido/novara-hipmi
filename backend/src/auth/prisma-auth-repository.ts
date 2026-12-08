import type { Prisma } from "../generated/prisma/client.js";
import type { Database } from "../infrastructure/prisma.js";
import type { AuditEntry, AuditRecorder } from "./audit.js";
import type { AdminIdentity, AdminRole, AuthRepository, StoredAdminSession } from "./auth-service.js";

const adminPublicSelect = { id: true, email: true, role: true, isActive: true } as const;

export class PrismaAuthRepository implements AuthRepository {
  constructor(private readonly db: Database) {}

  async findAdminByEmail(email: string): Promise<AdminIdentity | null> {
    const admin = await this.db.adminUser.findUnique({
      where: { email },
      select: { ...adminPublicSelect, passwordHash: true, developerCredential: { select: { passwordHash: true } } }
    });
    if (!admin) return null;
    const { developerCredential, ...identity } = admin;
    return { ...identity, developerPasswordHash: developerCredential?.passwordHash ?? null };
  }

  async createSession(input: {
    adminId: string;
    tokenHash: string;
    role: AdminRole;
    expiresAt: Date;
    ipHash?: string;
    userAgent?: string;
  }): Promise<{ id: string }> {
    return this.db.adminSession.create({
      data: {
        adminId: input.adminId,
        tokenHash: input.tokenHash,
        role: input.role,
        expiresAt: input.expiresAt,
        ipHash: input.ipHash ?? null,
        userAgent: input.userAgent ?? null
      },
      select: { id: true }
    });
  }

  async findSessionByTokenHash(tokenHash: string): Promise<StoredAdminSession | null> {
    const session = await this.db.adminSession.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        tokenHash: true,
        role: true,
        expiresAt: true,
        revokedAt: true,
        admin: { select: adminPublicSelect }
      }
    });
    if (!session) return null;
    // Authorization always uses the session's effective role, never the account role.
    return {
      id: session.id,
      tokenHash: session.tokenHash,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      accountRole: session.admin.role,
      admin: { ...session.admin, role: session.role }
    };
  }

  async revokeSession(tokenHash: string, revokedAt: Date): Promise<boolean> {
    const result = await this.db.adminSession.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt }
    });
    return result.count > 0;
  }
}

export class PrismaAuditRecorder implements AuditRecorder {
  constructor(private readonly db: Database) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.db.auditLog.create({
      data: {
        actorId: entry.actorId,
        eventType: entry.eventType,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        reason: entry.reason ?? null,
        requestId: entry.requestId ?? null,
        ipHash: entry.ipHash ?? null,
        ...(entry.oldValues ? { oldValues: entry.oldValues as Prisma.InputJsonValue } : {}),
        ...(entry.newValues ? { newValues: entry.newValues as Prisma.InputJsonValue } : {})
      }
    });
  }
}
