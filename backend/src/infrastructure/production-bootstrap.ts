import type { AdminRole } from "@hipmi/contracts";
import type { Prisma } from "../generated/prisma/client.js";

/** Data written by `npm run bootstrap:production` (see prisma/bootstrap-production.ts). */
export const BOOTSTRAP_EVENT = { slug: "break-the-court-vol-1", title: "BREAK THE COURT: VOLUME 1" } as const;

export interface BootstrapAdminInput {
  email: string;
  role: AdminRole;
  /** Already hashed; null when the caller has no password to write. */
  passwordHash: string | null;
  developerPasswordHash: string | null;
  resetPassword: boolean;
}

export interface BootstrapResult {
  event: "created" | "existing";
  eventSlug: string;
  admin: "created" | "updated" | "skipped";
}

/**
 * Idempotent, non-overwriting bootstrap: a DRAFT event with inactive categories and MANUAL payment
 * (only when no event exists yet) plus one admin account. Call inside one transaction
 * (`db.$transaction((tx) => bootstrapProduction(tx, ...))`); the advisory lock serializes
 * concurrent runs so they cannot create two events.
 */
export async function bootstrapProduction(tx: Prisma.TransactionClient, admin: BootstrapAdminInput): Promise<BootstrapResult> {
  const email = admin.email.trim().toLowerCase();
  await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(hashtext('hipmi-production-bootstrap'))");

  let eventResult: Pick<BootstrapResult, "event" | "eventSlug">;
  const existingEvent = await tx.event.findFirst({ orderBy: { createdAt: "desc" }, select: { slug: true } });
  if (existingEvent) {
    eventResult = { event: "existing", eventSlug: existingEvent.slug };
  } else {
    const event = await tx.event.create({
      data: { slug: BOOTSTRAP_EVENT.slug, title: BOOTSTRAP_EVENT.title, status: "DRAFT", timezone: "Asia/Jakarta", publishedContent: {} }
    });
    await tx.category.createMany({
      data: [
        { eventId: event.id, type: "TOURNAMENT", title: "Mini Tournament", priceIdr: 0, quota: 0, active: false },
        { eventId: event.id, type: "FUN_MATCH", title: "Fun Match", priceIdr: 0, quota: 0, active: false }
      ]
    });
    await tx.paymentSettings.create({ data: { eventId: event.id, activeMode: "MANUAL", midtransReady: false } });
    await tx.auditLog.create({
      data: {
        actorId: null,
        eventType: "PRODUCTION_BOOTSTRAP_EVENT",
        entityType: "Event",
        entityId: event.id,
        newValues: { slug: event.slug, status: "DRAFT", categories: ["TOURNAMENT", "FUN_MATCH"], paymentMode: "MANUAL" }
      }
    });
    eventResult = { event: "created", eventSlug: event.slug };
  }

  const existingAdmin = await tx.adminUser.findUnique({ where: { email }, select: { id: true } });
  if (!admin.passwordHash || (existingAdmin && !admin.resetPassword)) return { ...eventResult, admin: "skipped" };

  const saved = existingAdmin
    ? await tx.adminUser.update({ where: { id: existingAdmin.id }, data: { passwordHash: admin.passwordHash, role: admin.role, isActive: true } })
    : await tx.adminUser.create({ data: { email, passwordHash: admin.passwordHash, role: admin.role } });
  if (existingAdmin) {
    await tx.adminSession.updateMany({ where: { adminId: saved.id, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  if (admin.developerPasswordHash) {
    await tx.developerCredential.upsert({
      where: { adminId: saved.id },
      create: { adminId: saved.id, passwordHash: admin.developerPasswordHash },
      update: { passwordHash: admin.developerPasswordHash, rotatedAt: new Date() }
    });
  } else if (saved.role !== "DEVELOPER") {
    await tx.developerCredential.deleteMany({ where: { adminId: saved.id } });
  }
  await tx.auditLog.create({
    data: {
      actorId: null,
      eventType: existingAdmin ? "ADMIN_PASSWORD_RESET_CLI" : "ADMIN_CREATED_CLI",
      entityType: "AdminUser",
      entityId: saved.id,
      newValues: { role: saved.role, developerCredential: Boolean(admin.developerPasswordHash), source: "bootstrap-production" }
    }
  });
  return { ...eventResult, admin: existingAdmin ? "updated" : "created" };
}
