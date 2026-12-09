import type { Prisma } from "../generated/prisma/client.js";

/**
 * Pre-launch reset of ALL participant and guest data (owner decision 2026-12-09), used by
 * `npm run purge:participants -w backend` (prisma/purge-participants.ts).
 *
 * Removed: registrations (team members, follow proofs), payment attempts + proofs, tickets,
 * attendance, benefit redemptions, the whole email outbox, guests + guest attendance and webhook
 * events. Kept: admin accounts/sessions, event, schedule, categories, benefits, payment settings
 * (incl. QRIS) and the audit log; one PARTICIPANT_DATA_PURGED audit row records the counts.
 */
export interface PurgeCounts {
  registrations: number;
  teamMembers: number;
  followProofs: number;
  paymentAttempts: number;
  paymentProofs: number;
  tickets: number;
  attendances: number;
  benefitRedemptions: number;
  emailOutbox: number;
  guests: number;
  guestAttendances: number;
  webhookEvents: number;
}

export interface PurgePreview {
  counts: PurgeCounts;
  /** No names, emails or phone numbers: enough to recognise the rows in the admin panel. */
  registrations: Array<{ publicRef: string; category: string; status: string; paid: boolean; checkedIn: boolean; createdAt: Date }>;
  guests: Array<{ invitationRef: string; checkedIn: boolean }>;
}

export type PurgeResult =
  | { kind: "purged"; counts: PurgeCounts; files: string[] }
  | { kind: "changed"; expected: PurgeCounts; actual: PurgeCounts };

/** Tables written by registration, payment and guest flows: locked so nothing is added mid-purge. */
const LOCK_SQL = 'LOCK TABLE "Registration", "PaymentAttempt", "PaymentProof", "Guest" IN SHARE ROW EXCLUSIVE MODE';

/** Sequential on purpose: one transaction = one connection (pg rejects overlapping queries). */
export async function countParticipantData(tx: Prisma.TransactionClient): Promise<PurgeCounts> {
  return {
    registrations: await tx.registration.count(),
    teamMembers: await tx.teamMember.count(),
    followProofs: await tx.followProof.count(),
    paymentAttempts: await tx.paymentAttempt.count(),
    paymentProofs: await tx.paymentProof.count(),
    tickets: await tx.ticket.count(),
    attendances: await tx.attendance.count(),
    benefitRedemptions: await tx.benefitRedemption.count(),
    emailOutbox: await tx.emailOutbox.count(),
    guests: await tx.guest.count(),
    guestAttendances: await tx.guestAttendance.count(),
    webhookEvents: await tx.webhookEvent.count()
  };
}

export async function previewParticipantPurge(tx: Prisma.TransactionClient): Promise<PurgePreview> {
  const counts = await countParticipantData(tx);
  const rows = await tx.registration.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      publicRef: true,
      status: true,
      createdAt: true,
      category: { select: { type: true } },
      paymentAttempts: { select: { status: true } },
      ticket: { select: { attendance: { select: { id: true } } } }
    }
  });
  const guests = await tx.guest.findMany({ orderBy: { createdAt: "asc" }, select: { invitationRef: true, attendance: { select: { id: true } } } });
  return {
    counts,
    registrations: rows.map((row) => ({
      publicRef: row.publicRef,
      category: row.category.type,
      status: row.status,
      paid: row.paymentAttempts.some((attempt) => attempt.status === "PAID"),
      checkedIn: Boolean(row.ticket?.attendance),
      createdAt: row.createdAt
    })),
    guests: guests.map((guest) => ({ invitationRef: guest.invitationRef, checkedIn: Boolean(guest.attendance) }))
  };
}

const sameCounts = (a: PurgeCounts, b: PurgeCounts) => (Object.keys(a) as Array<keyof PurgeCounts>).every((key) => a[key] === b[key]);

/**
 * Deletes everything listed in PurgeCounts inside the caller's transaction. Refuses (kind "changed")
 * when the data no longer matches what the operator confirmed. Returns the private storage keys of
 * deleted proofs; remove those files only after the transaction commits.
 */
export async function purgeParticipantData(
  tx: Prisma.TransactionClient,
  input: { expected: PurgeCounts; reason: string; actorId?: string | null }
): Promise<PurgeResult> {
  await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '15s'");
  await tx.$executeRawUnsafe(LOCK_SQL);

  const actual = await countParticipantData(tx);
  if (!sameCounts(actual, input.expected)) return { kind: "changed", expected: input.expected, actual };

  const paymentProofs = await tx.paymentProof.findMany({ select: { privateStorageKey: true } });
  const followProofs = await tx.followProof.findMany({ select: { privateStorageKey: true } });
  const files = [...paymentProofs, ...followProofs].map((row) => row.privateStorageKey);

  // Children before parents: most relations are onDelete: Restrict.
  await tx.benefitRedemption.deleteMany({});
  await tx.attendance.deleteMany({});
  await tx.guestAttendance.deleteMany({});
  await tx.ticket.deleteMany({});
  await tx.paymentProof.deleteMany({});
  await tx.paymentAttempt.deleteMany({});
  await tx.emailOutbox.deleteMany({});
  await tx.followProof.deleteMany({});
  await tx.teamMember.deleteMany({});
  await tx.registration.deleteMany({});
  await tx.guest.deleteMany({});
  await tx.webhookEvent.deleteMany({});

  const after = await countParticipantData(tx);
  const leftover = (Object.keys(after) as Array<keyof PurgeCounts>).filter((key) => after[key] !== 0);
  if (leftover.length > 0) throw new Error(`Purge tidak tuntas (${leftover.join(", ")}); transaksi dibatalkan.`);

  await tx.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      eventType: "PARTICIPANT_DATA_PURGED",
      entityType: "Database",
      reason: input.reason,
      oldValues: { ...actual, files: files.length },
      newValues: { source: "cli:purge-participants" }
    }
  });
  return { kind: "purged", counts: actual, files };
}
