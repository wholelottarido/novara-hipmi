/**
 * Participant administration (F08-T02): list, detail, ticket resend.
 *
 * Read-only views over registrations of the latest event, with a server-derived stage so every screen
 * agrees on what "waiting for payment" or "expired" means. Paid registration data is not edited here.
 * Resending a ticket only queues a TICKET_RESEND email for a valid (ISSUED) ticket of a confirmed
 * registration; a resend still waiting in the outbox is not queued twice.
 *
 * Cancel and delete (OWN-1208-1, owner decision 2026-12-08):
 * - Cancel works for any registration that has not checked in: status CANCELLED (slot freed), ticket revoked,
 *   open payment attempts/proofs closed, queued emails cancelled. Data stays for reports and audit; a paid
 *   registration stays PAID on its attempt so the finance report shows it as "refund to be handled".
 * - Delete is permanent and only for registrations that never paid, never got a ticket and never took a benefit.
 *   Proof/follow files are removed after the commit. The audit row keeps no personal data.
 */
import type {
  ParticipantDetailView,
  ParticipantListItem,
  ParticipantListQuery,
  ParticipantListView,
  ParticipantStage
} from "@hipmi/contracts";
import type { Database } from "../../infrastructure/prisma.js";
import type { PrivateStorage } from "../../infrastructure/private-storage.js";
import { slotHoldingWhere } from "../event-settings/event-settings.js";
import { queueTicketResend, type ResendTicketResult } from "../tickets/ticket-admin.js";

export type { ResendTicketResult };

type Tx = Parameters<Parameters<Database["$transaction"]>[0]>[0];

export type CancelRegistrationResult =
  | { kind: "cancelled"; publicRef: string; wasPaid: boolean }
  | { kind: "blocked"; code: "ALREADY_CANCELLED" | "ALREADY_CHECKED_IN"; message: string }
  | { kind: "not-found" };

export type DeleteRegistrationResult =
  | { kind: "deleted"; publicRef: string }
  | { kind: "blocked"; code: "HAS_PAYMENT_RECORDS"; message: string }
  | { kind: "not-found" };

const OPEN_ATTEMPT_STATUSES = ["PENDING_PAYMENT", "PENDING_VERIFICATION", "NEEDS_REVIEW"] as const;

type ActionFacts = {
  status: ListRow["status"];
  paymentAttempts: Array<{ status: string; proofs?: Array<{ status: string }> }>;
  ticket: { attendance: { id: string } | null } | null;
  benefitCount: number;
};

/** One rule for the panel buttons and the API guards. */
export function adminActionsOf(row: ActionFacts): ParticipantDetailView["actions"] {
  let cancelBlockedReason: string | null = null;
  if (row.status === "CANCELLED") cancelBlockedReason = "Pendaftaran ini sudah dibatalkan.";
  else if (row.ticket?.attendance) cancelBlockedReason = "Peserta sudah check-in. Bila check-in itu salah, batalkan check-in dulu; setelah itu pendaftaran bisa dibatalkan.";

  let deleteBlockedReason: string | null = null;
  const paid = row.paymentAttempts.some(
    (attempt) => attempt.status === "PAID" || attempt.status === "REFUNDED" || (attempt.proofs ?? []).some((proof) => proof.status === "APPROVED")
  );
  if (row.status === "CONFIRMED" || paid || row.ticket || row.benefitCount > 0) {
    deleteBlockedReason = "Pendaftaran ini sudah pernah dibayar, punya tiket atau benefit. Data harus tetap tersimpan untuk laporan; gunakan Batalkan.";
  }
  let undoCheckInBlockedReason: string | null = null;
  if (!row.ticket?.attendance) undoCheckInBlockedReason = "Peserta belum check-in.";
  else if (row.benefitCount > 0) undoCheckInBlockedReason = "Benefit sudah diambil, jadi check-in tidak bisa dibatalkan.";
  return {
    canCancel: cancelBlockedReason === null,
    cancelBlockedReason,
    canDelete: deleteBlockedReason === null,
    deleteBlockedReason,
    canUndoCheckIn: undoCheckInBlockedReason === null,
    undoCheckInBlockedReason
  };
}

async function lockedFacts(tx: Tx, id: string, eventId: string) {
  await tx.$queryRaw`SELECT id FROM "Registration" WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.registration.findFirst({
    where: { id, eventId },
    select: {
      id: true,
      publicRef: true,
      status: true,
      category: { select: { type: true } },
      delegationType: true,
      paymentAttempts: { select: { id: true, status: true, amountIdr: true, proofs: { select: { id: true, status: true, privateStorageKey: true } } } },
      ticket: { select: { id: true, status: true, attendance: { select: { id: true } } } },
      followProofs: { select: { privateStorageKey: true } },
      _count: { select: { benefitRedemptions: true } }
    }
  });
}


const listSelect = {
  id: true,
  publicRef: true,
  status: true,
  teamName: true,
  contactName: true,
  email: true,
  delegationType: true,
  institution: true,
  whatsapp: true,
  priceSnapshotIdr: true,
  modeSnapshot: true,
  createdAt: true,
  reservationExpiresAt: true,
  confirmedAt: true,
  category: { select: { type: true, title: true } },
  teamMembers: { orderBy: { sortOrder: "asc" as const }, select: { name: true } },
  paymentAttempts: { orderBy: { createdAt: "desc" as const }, select: { id: true, status: true, amountIdr: true } },
  ticket: { select: { attendance: { select: { id: true } } } }
} as const;

type ListRow = {
  id: string;
  publicRef: string;
  status: "PENDING" | "CONFIRMED" | "EXPIRED" | "CANCELLED" | "NEEDS_REVIEW";
  teamName: string | null;
  contactName: string;
  email: string;
  delegationType: "HIPMI_PT" | "EXTERNAL";
  institution: string | null;
  whatsapp: string | null;
  priceSnapshotIdr: number;
  modeSnapshot: "MANUAL" | "MIDTRANS";
  createdAt: Date;
  reservationExpiresAt: Date | null;
  confirmedAt: Date | null;
  category: { type: "TOURNAMENT" | "FUN_MATCH"; title: string };
  teamMembers: Array<{ name: string }>;
  /** Newest first. */
  paymentAttempts: Array<{ id: string; status: string; amountIdr: number }>;
  ticket: { attendance: { id: string } | null } | null;
};

export function stageOf(row: Pick<ListRow, "status" | "reservationExpiresAt" | "paymentAttempts" | "ticket">, now: Date): ParticipantStage {
  if (row.status === "CANCELLED") return "CANCELLED";
  if (row.status === "CONFIRMED") return row.ticket?.attendance ? "CHECKED_IN" : "CONFIRMED";
  if (row.status === "EXPIRED") return "EXPIRED";
  if (row.status === "NEEDS_REVIEW" || row.paymentAttempts.some((attempt) => attempt.status === "PENDING_VERIFICATION")) return "AWAITING_REVIEW";
  if (row.reservationExpiresAt && row.reservationExpiresAt <= now) return "EXPIRED";
  return "AWAITING_PAYMENT";
}

function toItem(row: ListRow, now: Date): ParticipantListItem {
  return {
    id: row.id,
    publicRef: row.publicRef,
    stage: stageOf(row, now),
    category: row.category,
    teamName: row.teamName,
    contactName: row.contactName,
    email: row.email,
    delegationType: row.delegationType,
    institution: row.institution,
    members: row.teamMembers.map((member) => member.name),
    whatsapp: row.whatsapp,
    // Total incl. admin fee (payment attempt amount); ticket price only for legacy rows without one.
    amountIdr: row.paymentAttempts[0]?.amountIdr ?? row.priceSnapshotIdr,
    paymentMode: row.modeSnapshot,
    createdAt: row.createdAt.toISOString(),
    reservationExpiresAt: row.reservationExpiresAt?.toISOString() ?? null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null
  };
}

/** Prisma filters matching `stageOf` (kept side by side so they cannot drift apart unnoticed). */
function stageWhere(filter: ParticipantListQuery["status"], now: Date) {
  const underReview = { paymentAttempts: { some: { status: "PENDING_VERIFICATION" as const } } };
  switch (filter) {
    case "awaiting-review":
      return { OR: [{ status: "NEEDS_REVIEW" as const }, { status: "PENDING" as const, ...underReview }] };
    case "awaiting-payment":
      return {
        status: "PENDING" as const,
        paymentAttempts: { none: { status: "PENDING_VERIFICATION" as const } },
        OR: [{ reservationExpiresAt: null }, { reservationExpiresAt: { gt: now } }]
      };
    case "confirmed":
      return { status: "CONFIRMED" as const };
    case "checked-in":
      return { status: "CONFIRMED" as const, ticket: { is: { attendance: { isNot: null } } } };
    case "expired":
      return {
        OR: [
          { status: "EXPIRED" as const },
          { status: "PENDING" as const, reservationExpiresAt: { lte: now }, paymentAttempts: { none: { status: "PENDING_VERIFICATION" as const } } }
        ]
      };
    case "cancelled":
      return { status: "CANCELLED" as const };
    default:
      return {};
  }
}

const isPreview = (status: string, lastError: string | null) => status === "SENT" && (lastError ?? "").startsWith("Pratinjau");

export class ParticipantService {
  private readonly now: () => Date;

  private readonly storage: PrivateStorage | undefined;

  constructor(
    private readonly db: Database,
    options: { now?: () => Date; storage?: PrivateStorage } = {}
  ) {
    this.now = options.now ?? (() => new Date());
    this.storage = options.storage;
  }

  private async latestEventId(): Promise<string | null> {
    const event = await this.db.event.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true } });
    return event?.id ?? null;
  }

  async list(query: ParticipantListQuery): Promise<ParticipantListView | null> {
    const eventId = await this.latestEventId();
    if (!eventId) return null;
    const now = this.now();
    const q = query.q;
    const search = q
      ? {
          OR: [
            { publicRef: { contains: q, mode: "insensitive" as const } },
            { contactName: { contains: q, mode: "insensitive" as const } },
            { teamName: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            { institution: { contains: q, mode: "insensitive" as const } },
            { teamMembers: { some: { name: { contains: q, mode: "insensitive" as const } } } }
          ]
        }
      : {};
    const category = query.category === "all" ? {} : { category: { type: query.category } };
    const where = { AND: [{ eventId }, search, category, stageWhere(query.status, now)] };
    const scoped = { eventId };

    const [rows, matched, total, awaitingPayment, awaitingReview, confirmed, checkedIn, categories, held] = await Promise.all([
      this.db.registration.findMany({ where, select: listSelect, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: query.offset, take: query.limit }),
      this.db.registration.count({ where }),
      this.db.registration.count({ where: scoped }),
      this.db.registration.count({ where: { AND: [scoped, stageWhere("awaiting-payment", now)] } }),
      this.db.registration.count({ where: { AND: [scoped, stageWhere("awaiting-review", now)] } }),
      this.db.registration.count({ where: { AND: [scoped, stageWhere("confirmed", now)] } }),
      this.db.registration.count({ where: { AND: [scoped, stageWhere("checked-in", now)] } }),
      this.db.category.findMany({ where: { eventId }, orderBy: { type: "asc" }, select: { id: true, type: true, title: true, quota: true } }),
      this.db.registration.groupBy({ by: ["categoryId", "status"], where: { eventId, ...slotHoldingWhere() }, _count: { _all: true } })
    ]);

    return {
      items: rows.map((row) => toItem(row, now)),
      matched,
      stats: {
        total,
        awaitingPayment,
        awaitingReview,
        confirmed,
        checkedIn,
        categories: categories.map((row) => {
          const groups = held.filter((group) => group.categoryId === row.id);
          const confirmedCount = groups.filter((group) => group.status === "CONFIRMED").reduce((sum, group) => sum + group._count._all, 0);
          const all = groups.reduce((sum, group) => sum + group._count._all, 0);
          return { type: row.type, title: row.title, quota: row.quota, confirmed: confirmedCount, held: all - confirmedCount };
        })
      }
    };
  }

  async detail(id: string): Promise<ParticipantDetailView | null> {
    const eventId = await this.latestEventId();
    if (!eventId) return null;
    const row = await this.db.registration.findFirst({
      where: { id, eventId },
      select: {
        ...listSelect,
        paymentAttempts: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            provider: true,
            status: true,
            amountIdr: true,
            createdAt: true,
            confirmedAt: true,
            reviewReason: true,
            reviewedBy: { select: { email: true } },
            proofs: { orderBy: { version: "desc" }, select: { id: true, version: true, status: true, originalName: true, uploadedAt: true, rejectionReason: true } }
          }
        },
        ticket: {
          select: {
            status: true,
            issuedAt: true,
            revokedAt: true,
            revokeReason: true,
            attendance: { select: { id: true, checkedInAt: true, checkedInBy: { select: { email: true } } } }
          }
        },
        followProofs: { orderBy: { account: "asc" }, select: { id: true, account: true, uploadedAt: true } },
        _count: { select: { benefitRedemptions: true } },
        emailOutbox: { orderBy: { createdAt: "desc" }, take: 20, select: { kind: true, status: true, createdAt: true, sentAt: true, lastError: true } }
      }
    });
    if (!row) return null;
    const now = this.now();
    const item = toItem(row, now);
    const cancelled =
      row.status === "CANCELLED"
        ? await this.db.auditLog.findFirst({
            where: { entityType: "Registration", entityId: id, eventType: "PARTICIPANT_CANCELLED" },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, reason: true, actor: { select: { email: true } } }
          })
        : null;
    return {
      ...item,
      followProofs: row.followProofs.map((proof) => ({ id: proof.id, account: proof.account, uploadedAt: proof.uploadedAt.toISOString() })),
      payments: row.paymentAttempts.map((attempt) => ({
        id: attempt.id,
        provider: attempt.provider,
        status: attempt.status,
        amountIdr: attempt.amountIdr,
        createdAt: attempt.createdAt.toISOString(),
        confirmedAt: attempt.confirmedAt?.toISOString() ?? null,
        reviewReason: attempt.reviewReason,
        reviewedBy: attempt.reviewedBy?.email ?? null,
        proofs: attempt.proofs.map((proof) => ({
          id: proof.id,
          version: proof.version,
          status: proof.status,
          originalName: proof.originalName,
          uploadedAt: proof.uploadedAt.toISOString(),
          rejectionReason: proof.rejectionReason
        }))
      })),
      ticket: row.ticket
        ? { status: row.ticket.status, issuedAt: row.ticket.issuedAt.toISOString(), revokedAt: row.ticket.revokedAt?.toISOString() ?? null, revokeReason: row.ticket.revokeReason }
        : null,
      checkIn: row.ticket?.attendance ? { at: row.ticket.attendance.checkedInAt.toISOString(), by: row.ticket.attendance.checkedInBy.email } : null,
      emails: row.emailOutbox.map((email) => ({
        kind: email.kind,
        status: email.status,
        at: (email.sentAt ?? email.createdAt).toISOString(),
        previewOnly: isPreview(email.status, email.lastError),
        lastError: isPreview(email.status, email.lastError) ? null : email.lastError
      })),
      cancellation:
        row.status === "CANCELLED"
          ? { at: cancelled?.createdAt.toISOString() ?? null, by: cancelled?.actor?.email ?? null, reason: cancelled?.reason ?? null }
          : null,
      actions: adminActionsOf({
        status: row.status,
        paymentAttempts: row.paymentAttempts,
        ticket: row.ticket,
        benefitCount: row._count.benefitRedemptions
      })
    };
  }

  resendTicket(id: string): Promise<ResendTicketResult> {
    return queueTicketResend(this.db, id, this.now());
  }

  async cancel(input: { id: string; reason: string; adminId: string; ipHash?: string; requestId?: string }): Promise<CancelRegistrationResult> {
    const eventId = await this.latestEventId();
    if (!eventId) return { kind: "not-found" };
    const now = this.now();
    return this.db.$transaction(async (tx) => {
      const row = await lockedFacts(tx, input.id, eventId);
      if (!row) return { kind: "not-found" as const };
      const actions = adminActionsOf({ status: row.status, paymentAttempts: row.paymentAttempts, ticket: row.ticket, benefitCount: row._count.benefitRedemptions });
      if (!actions.canCancel) {
        return { kind: "blocked" as const, code: row.status === "CANCELLED" ? ("ALREADY_CANCELLED" as const) : ("ALREADY_CHECKED_IN" as const), message: actions.cancelBlockedReason ?? "" };
      }
      const note = `Pendaftaran dibatalkan panitia: ${input.reason}`;
      const openAttempts = row.paymentAttempts.filter((attempt) => (OPEN_ATTEMPT_STATUSES as readonly string[]).includes(attempt.status));
      const wasPaid = row.paymentAttempts.some((attempt) => attempt.status === "PAID");
      await tx.registration.update({ where: { id: row.id }, data: { status: "CANCELLED" } });
      if (openAttempts.length > 0) {
        await tx.paymentProof.updateMany({
          where: { paymentAttemptId: { in: openAttempts.map((attempt) => attempt.id) }, status: "PENDING" },
          data: { status: "REJECTED", rejectionReason: note, reviewedById: input.adminId, reviewedAt: now }
        });
        await tx.paymentAttempt.updateMany({
          where: { id: { in: openAttempts.map((attempt) => attempt.id) } },
          data: { status: "CANCELLED", reviewReason: note, reviewedById: input.adminId, version: { increment: 1 } }
        });
      }
      const revokeTicket = row.ticket?.status === "ISSUED";
      if (revokeTicket && row.ticket) {
        await tx.ticket.update({ where: { id: row.ticket.id }, data: { status: "REVOKED", revokedAt: now, revokedById: input.adminId, revokeReason: note } });
      }
      const emails = await tx.emailOutbox.updateMany({
        where: { registrationId: row.id, status: "QUEUED" },
        data: { status: "CANCELLED", lastError: "Dibatalkan: pendaftaran dibatalkan panitia." }
      });
      await tx.auditLog.create({
        data: {
          actorId: input.adminId,
          eventType: "PARTICIPANT_CANCELLED",
          entityType: "Registration",
          entityId: row.id,
          reason: input.reason,
          ...(input.ipHash ? { ipHash: input.ipHash } : {}),
          ...(input.requestId ? { requestId: input.requestId } : {}),
          oldValues: { status: row.status, publicRef: row.publicRef, paid: wasPaid, ticketStatus: row.ticket?.status ?? null },
          newValues: { status: "CANCELLED", ticketRevoked: revokeTicket, attemptsCancelled: openAttempts.length, emailsCancelled: emails.count, refundToHandle: wasPaid }
        }
      });
      return { kind: "cancelled" as const, publicRef: row.publicRef, wasPaid };
    });
  }

  async remove(input: { id: string; reason: string; adminId: string; ipHash?: string; requestId?: string }): Promise<DeleteRegistrationResult> {
    const eventId = await this.latestEventId();
    if (!eventId) return { kind: "not-found" };
    const result = await this.db.$transaction(async (tx) => {
      const row = await lockedFacts(tx, input.id, eventId);
      if (!row) return { kind: "not-found" as const };
      const actions = adminActionsOf({ status: row.status, paymentAttempts: row.paymentAttempts, ticket: row.ticket, benefitCount: row._count.benefitRedemptions });
      if (!actions.canDelete) return { kind: "blocked" as const, code: "HAS_PAYMENT_RECORDS" as const, message: actions.deleteBlockedReason ?? "" };
      const files = [
        ...row.paymentAttempts.flatMap((attempt) => attempt.proofs.map((proof) => proof.privateStorageKey)),
        ...row.followProofs.map((proof) => proof.privateStorageKey)
      ];
      const attemptIds = row.paymentAttempts.map((attempt) => attempt.id);
      await tx.paymentProof.deleteMany({ where: { paymentAttemptId: { in: attemptIds } } });
      await tx.paymentAttempt.deleteMany({ where: { registrationId: row.id } });
      await tx.emailOutbox.deleteMany({ where: { registrationId: row.id } });
      // Team members and follow proofs cascade with the registration.
      await tx.registration.delete({ where: { id: row.id } });
      await tx.auditLog.create({
        data: {
          actorId: input.adminId,
          eventType: "PARTICIPANT_DELETED",
          entityType: "Registration",
          entityId: row.id,
          reason: input.reason,
          ...(input.ipHash ? { ipHash: input.ipHash } : {}),
          ...(input.requestId ? { requestId: input.requestId } : {}),
          // No names, emails or phone numbers: only what is needed to explain a gap in the numbers.
          oldValues: {
            publicRef: row.publicRef,
            status: row.status,
            category: row.category.type,
            delegationType: row.delegationType,
            paymentAttempts: row.paymentAttempts.map((attempt) => ({ status: attempt.status, amountIdr: attempt.amountIdr })),
            files: files.length
          }
        }
      });
      return { kind: "deleted" as const, publicRef: row.publicRef, files };
    });
    if (result.kind !== "deleted") return result;
    // Files go after the commit: a failed transaction never leaves a record pointing at a missing file.
    if (this.storage) {
      const storage = this.storage;
      await Promise.all(result.files.map((key) => storage.remove(key).catch(() => undefined)));
    }
    return { kind: "deleted", publicRef: result.publicRef };
  }
}
