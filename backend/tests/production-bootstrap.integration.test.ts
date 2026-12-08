import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../src/auth/password.js";
import { assertDatabaseTarget } from "../src/infrastructure/database-target.js";
import { BOOTSTRAP_EVENT, bootstrapProduction } from "../src/infrastructure/production-bootstrap.js";
import { createPrismaClient, type Database } from "../src/infrastructure/prisma.js";
import type { Prisma } from "../src/generated/prisma/client.js";

const url = process.env.TEST_DATABASE_URL;
const EMAIL = `it-bootstrap-${Date.now()}@example.test`;

class Rollback extends Error {}

describe.skipIf(!url)("production bootstrap logic (local disposable test database)", () => {
  let db: Database;

  beforeAll(() => {
    const target = assertDatabaseTarget(url, "test");
    if (!target.disposable) throw new Error("Integration test ditolak: database test harus disposable.");
    db = createPrismaClient(url as string);
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  /**
   * Simulates an empty, freshly migrated production database: TRUNCATE inside a transaction that is
   * always rolled back, so fixtures left by other test files are untouched.
   */
  async function inEmptyDatabase(run: (tx: Prisma.TransactionClient) => Promise<void>) {
    const outcome = db.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe('TRUNCATE "Event", "AdminUser", "AuditLog" CASCADE');
        await run(tx);
        throw new Rollback();
      },
      { timeout: 30_000 }
    );
    await expect(outcome).rejects.toBeInstanceOf(Rollback);
  }

  it("creates a closed DRAFT event, inactive categories, MANUAL payment and the admin, and never overwrites on re-run", async () => {
    const before = await db.event.count();
    await inEmptyDatabase(async (tx) => {
      const first = await bootstrapProduction(tx, {
        email: EMAIL.toUpperCase(),
        role: "ADMIN",
        passwordHash: await hashPassword("bootstrap-password-1"),
        developerPasswordHash: null,
        resetPassword: false
      });
      expect(first).toEqual({ event: "created", eventSlug: BOOTSTRAP_EVENT.slug, admin: "created" });

      const event = await tx.event.findUniqueOrThrow({ where: { slug: BOOTSTRAP_EVENT.slug }, include: { categories: true, paymentSettings: true } });
      expect(event).toMatchObject({ title: BOOTSTRAP_EVENT.title, status: "DRAFT", eventDate: null });
      expect(event.categories.map((category) => [category.type, category.active, category.priceIdr, category.quota]).sort()).toEqual([
        ["FUN_MATCH", false, 0, 0],
        ["TOURNAMENT", false, 0, 0]
      ]);
      expect(event.paymentSettings?.activeMode).toBe("MANUAL");
      expect(await tx.auditLog.count({ where: { entityId: event.id, eventType: "PRODUCTION_BOOTSTRAP_EVENT" } })).toBe(1);

      // Re-run after the admin edited prices: nothing overwritten, existing admin skipped without reset.
      await tx.category.updateMany({ where: { eventId: event.id }, data: { priceIdr: 175000 } });
      const second = await bootstrapProduction(tx, {
        email: EMAIL,
        role: "DEVELOPER",
        passwordHash: await hashPassword("other-password-2"),
        developerPasswordHash: null,
        resetPassword: false
      });
      expect(second).toEqual({ event: "existing", eventSlug: BOOTSTRAP_EVENT.slug, admin: "skipped" });
      expect(await tx.event.count()).toBe(1);
      expect(await tx.category.count({ where: { eventId: event.id, priceIdr: 175000 } })).toBe(2);
      const admin = await tx.adminUser.findUniqueOrThrow({ where: { email: EMAIL } });
      expect(admin.role).toBe("ADMIN");
      expect(await verifyPassword("bootstrap-password-1", admin.passwordHash)).toBe(true);

      // Explicit reset: new password, developer credential, sessions revoked.
      await tx.adminSession.create({ data: { adminId: admin.id, tokenHash: `it-${Date.now()}`, role: "ADMIN", expiresAt: new Date(Date.now() + 3_600_000) } });
      const third = await bootstrapProduction(tx, {
        email: EMAIL,
        role: "DEVELOPER",
        passwordHash: await hashPassword("new-password-3"),
        developerPasswordHash: await hashPassword("developer-password-4"),
        resetPassword: true
      });
      expect(third.admin).toBe("updated");
      const updated = await tx.adminUser.findUniqueOrThrow({ where: { email: EMAIL }, include: { developerCredential: true, sessions: true } });
      expect(updated.role).toBe("DEVELOPER");
      expect(await verifyPassword("new-password-3", updated.passwordHash)).toBe(true);
      expect(updated.developerCredential).not.toBeNull();
      expect(updated.sessions.every((session) => session.revokedAt !== null)).toBe(true);
    });
    // Rolled back: the shared test database is unchanged.
    expect(await db.event.count()).toBe(before);
    expect(await db.adminUser.count({ where: { email: EMAIL } })).toBe(0);
  });
});
