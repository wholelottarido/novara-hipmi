import type { Prisma } from "../generated/prisma/client.js";
import type { Database } from "../infrastructure/prisma.js";
import type { AuditEntry, AuditRecorder } from "./audit.js";
import type { AdminIdentity, AuthRepository, StoredAdminSession } from "./auth-service.js";

const adminPublicSelect = { id: true, email: true, role: true, isActive: true } as const;

export class PrismaAuthRepository implements AuthRepository {
  constructor(private readonly db: Database) {}

  async findAdminByEmail(email: string): Promise<AdminIdentity | null> {
    return this.db.adminUser.findUnique({
      where: { email },
      select: { ...adminPublicSelect, passwordHash: true }
    });
  }

  async createSession(input: {
    adminId: string;
    tokenHash: string;
    expiresAt: Date;
    ipHash?: string;
    userAgent?: string;
  }): Promise<{ id: string }> {
    return this.db.adminSession.create({
      data: {
        adminId: input.adminId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        ipHash: input.ipHash ?? null,
        userAgent: input.userAgent ?? null
      },
      select: { id: true }
    });
  }

  async findSessionByTokenHash(tokenHash: string): Promise<StoredAdminSession | null> {
    return this.db.adminSession.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        tokenHash: true,
        expiresAt: true,
        revokedAt: true,
        admin: { select: adminPublicSelect }
      }
    });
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
