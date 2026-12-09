import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertDatabaseTarget } from "../src/infrastructure/database-target.js";
import { countParticipantData, previewParticipantPurge, purgeParticipantData } from "../src/infrastructure/participant-purge.js";
import { createPrismaClient, type Database } from "../src/infrastructure/prisma.js";
import type { Prisma } from "../src/generated/prisma/client.js";

const url = process.env.TEST_DATABASE_URL;
const STAMP = Date.now();

class Rollback extends Error {}

describe.skipIf(!url)("participant purge (local disposable test database)", () => {
  let db: Database;

  beforeAll(() => {
    const target = assertDatabaseTarget(url, "test");
    if (!target.disposable) throw new Error("Integration test ditolak: database test harus disposable.");
    db = createPrismaClient(url as string);
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  /** Runs inside a transaction that is always rolled back, so other test fixtures stay untouched. */
  async function rolledBack(run: (tx: Prisma.TransactionClient) => Promise<void>) {
    const outcome = db.$transaction(
      async (tx) => {
        await run(tx);
        throw new Rollback();
      },
      { timeout: 60_000 }
    );
    await expect(outcome).rejects.toBeInstanceOf(Rollback);
  }

  /** One fully linked participant (team, proofs, ticket, check-in, benefit, email) and one checked-in guest. */
  async function seedEverything(tx: Prisma.TransactionClient) {
    const admin = await tx.adminUser.create({ data: { email: `it-purge-${STAMP}@example.test`, passwordHash: "x", role: "ADMIN" } });
    const event = await tx.event.create({ data: { slug: `it-purge-${STAMP}`, title: "IT purge" } });
    const category = await tx.category.create({ data: { eventId: event.id, type: "TOURNAMENT", title: "Turnamen", priceIdr: 1000, quota: 4, teamSize: 2 } });
    await tx.paymentSettings.create({ data: { eventId: event.id, activeMode: "MANUAL" } });
    const registration = await tx.registration.create({
      data: {
        publicRef: `REG-P${String(STAMP).slice(-7)}`,
        eventId: event.id,
        categoryId: category.id,
        modeSnapshot: "MANUAL",
        priceSnapshotIdr: 1000,
        contactName: "TEST Purge",
        email: "purge@example.test",
        delegationType: "EXTERNAL",
        teamName: "TEST",
        status: "CONFIRMED",
        accessTokenHash: `it-purge-access-${STAMP}`,
        teamMembers: { create: [{ name: "A", sortOrder: 0 }, { name: "B", sortOrder: 1 }] },
        followProofs: { create: { account: "HIPMI_PT_UNJ", privateStorageKey: `follows/${crypto.randomUUID()}.png`, mimeType: "image/png", sizeBytes: 1, sha256: "x" } }
      }
    });
    const attempt = await tx.paymentAttempt.create({ data: { registrationId: registration.id, provider: "MANUAL", amountIdr: 1000, status: "PAID", reviewedById: admin.id } });
    await tx.paymentProof.create({
      data: { paymentAttemptId: attempt.id, version: 1, privateStorageKey: `proofs/${crypto.randomUUID()}.jpg`, originalName: "a.jpg", mimeType: "image/jpeg", sizeBytes: 1, sha256: "x", status: "APPROVED" }
    });
    const ticket = await tx.ticket.create({ data: { registrationId: registration.id, tokenHash: `it-purge-ticket-${STAMP}`, encryptedToken: Buffer.from("x") } });
    await tx.attendance.create({ data: { ticketId: ticket.id, checkedInById: admin.id } });
    await tx.benefitRedemption.create({ data: { subjectType: "REGISTRATION", registrationId: registration.id, benefitKey: "jersey", redeemedById: admin.id } });
    await tx.emailOutbox.create({ data: { registrationId: registration.id, kind: "TICKET_DELIVERY", idempotencyKey: `it-purge-mail-${STAMP}` } });
    const guest = await tx.guest.create({ data: { eventId: event.id, invitationRef: `G-${STAMP}`, name: "Tamu TEST" } });
    await tx.guestAttendance.create({ data: { guestId: guest.id, checkedInById: admin.id, identityNote: "KTP" } });
    await tx.emailOutbox.create({ data: { guestId: guest.id, kind: "GUEST_INVITATION", idempotencyKey: `it-purge-guest-mail-${STAMP}` } });
    await tx.webhookEvent.create({ data: { provider: "MIDTRANS", dedupeKey: `it-purge-hook-${STAMP}` } });
    return { admin, event, registration };
  }

  it("deletes every participant/guest record, keeps admins, event config and the audit log, and returns proof files", async () => {
    await rolledBack(async (tx) => {
      const { admin, event, registration } = await seedEverything(tx);
      const kept = async () => ({
        admins: await tx.adminUser.count(),
        events: await tx.event.count(),
        categories: await tx.category.count(),
        paymentSettings: await tx.paymentSettings.count(),
        audit: await tx.auditLog.count()
      });
      const keptBefore = await kept();

      const preview = await previewParticipantPurge(tx);
      expect(preview.registrations.find((row) => row.publicRef === registration.publicRef)).toMatchObject({ category: "TOURNAMENT", paid: true, checkedIn: true });
      expect(preview.guests.some((guest) => guest.checkedIn)).toBe(true);
      // The preview never carries personal data.
      expect(JSON.stringify(preview)).not.toMatch(/purge@example\.test|TEST Purge|Tamu TEST/);

      const result = await purgeParticipantData(tx, { expected: preview.counts, reason: "Uji purge", actorId: admin.id });
      expect(result.kind).toBe("purged");
      if (result.kind !== "purged") return;
      expect(result.counts).toEqual(preview.counts);
      expect(result.files).toHaveLength(preview.counts.paymentProofs + preview.counts.followProofs);
      expect(result.files.every((key) => /^(proofs|follows)\//.test(key))).toBe(true);

      expect(Object.values(await countParticipantData(tx)).every((value) => value === 0)).toBe(true);
      const keptAfter = await kept();
      expect(keptAfter).toEqual({ ...keptBefore, audit: keptBefore.audit + 1 });
      expect(await tx.event.findUnique({ where: { id: event.id } })).not.toBeNull();
      const audit = await tx.auditLog.findFirstOrThrow({ where: { eventType: "PARTICIPANT_DATA_PURGED" }, orderBy: { createdAt: "desc" } });
      expect(audit).toMatchObject({ actorId: admin.id, entityType: "Database", reason: "Uji purge" });
      expect(audit.oldValues).toMatchObject({ registrations: preview.counts.registrations, guests: preview.counts.guests, files: result.files.length });
    });
  });

  it("refuses and deletes nothing when the data changed after the preview", async () => {
    await rolledBack(async (tx) => {
      await seedEverything(tx);
      const preview = await previewParticipantPurge(tx);
      const stale = { ...preview.counts, registrations: preview.counts.registrations - 1 };
      const result = await purgeParticipantData(tx, { expected: stale, reason: "Uji purge" });
      expect(result).toEqual({ kind: "changed", expected: stale, actual: preview.counts });
      expect(await countParticipantData(tx)).toEqual(preview.counts);
    });
  });
});
