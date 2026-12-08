/**
 * Manual payment review (F06-T03/T04): queue, proof access, approve, reject.
 *
 * - An uploaded proof never confirms anything by itself; only an admin decision on the LATEST pending proof does.
 * - Decisions lock the payment attempt row (`SELECT … FOR UPDATE`) and check its state inside the same
 *   transaction, so two admins (or a double click) cannot both approve/reject; the loser gets 409.
 * - A bank statement reference can confirm only one payment (unique `verifiedBankReference`).
 * - Approval confirms the registration and keeps its slot; rejection restarts the payment hold so the
 *   participant can upload a corrected proof (resubmission).
 * - Participant emails are queued in the durable outbox in the same transaction (sending is separate).
 */
import type { PaymentQueueItem, PaymentQueueQuery, PaymentQueueView } from "@hipmi/contracts";
import { AppError } from "../../http/app-error.js";
import type { Database } from "../../infrastructure/prisma.js";
import type { TicketCrypto } from "../tickets/ticket-crypto.js";
import { issueTicketIn } from "../tickets/tickets.js";

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";

const conflict = (code: string, message: string) => new AppError({ status: 409, code, message });

export interface ReviewDecision {
  attemptId: string;
  proofId: string;
  adminId: string;
  ipHash?: string;
  requestId?: string;
}

export class PaymentReviewService {
  private readonly holdMs: number;
  private readonly now: () => Date;
  private readonly tickets: TicketCrypto;

  constructor(
    private readonly db: Database,
    options: { holdHours: number; tickets: TicketCrypto; now?: () => Date }
  ) {
    this.holdMs = options.holdHours * 60 * 60 * 1000;
    this.now = options.now ?? (() => new Date());
    this.tickets = options.tickets;
  }

  private async latestEventId(): Promise<string | null> {
    const event = await this.db.event.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true } });
    return event?.id ?? null;
  }

  async list(query: PaymentQueueQuery): Promise<PaymentQueueView> {
    const eventId = await this.latestEventId();
    if (!eventId) return { items: [], matched: 0, counts: { PENDING_VERIFICATION: 0, PAID: 0, REJECTED: 0 } };
    const q = query.q;
    const registration = {
      eventId,
      ...(q
        ? {
            OR: [
              { publicRef: { contains: q, mode: "insensitive" as const } },
              { contactName: { contains: q, mode: "insensitive" as const } },
              { teamName: { contains: q, mode: "insensitive" as const } },
              { email: { contains: q, mode: "insensitive" as const } }
            ]
          }
        : {})
    };
    const base = { provider: "MANUAL" as const, registration };
    const where = query.status === "all" ? { ...base, status: { in: ["PENDING_VERIFICATION" as const, "PAID" as const, "REJECTED" as const] } } : { ...base, status: query.status };
    const [rows, matched, grouped] = await Promise.all([
      this.db.paymentAttempt.findMany({
        where,
        // Oldest waiting first (fair queue); decided ones newest first.
        orderBy: query.status === "PENDING_VERIFICATION" ? [{ updatedAt: "asc" }, { id: "asc" }] : [{ updatedAt: "desc" }, { id: "asc" }],
        skip: query.offset,
        take: query.limit,
        select: {
          id: true,
          status: true,
          amountIdr: true,
          provider: true,
          updatedAt: true,
          confirmedAt: true,
          reviewReason: true,
          reviewedBy: { select: { email: true } },
          registration: {
            select: {
              publicRef: true,
              status: true,
              teamName: true,
              contactName: true,
              email: true,
              delegationType: true,
              institution: true,
              whatsapp: true,
              createdAt: true,
              category: { select: { title: true, type: true } },
              teamMembers: { select: { name: true }, orderBy: { sortOrder: "asc" } },
              followProofs: { select: { id: true, account: true, uploadedAt: true }, orderBy: { account: "asc" } }
            }
          },
          proofs: {
            orderBy: { version: "desc" },
            select: {
              id: true,
              version: true,
              status: true,
              mimeType: true,
              sizeBytes: true,
              originalName: true,
              uploadedAt: true,
              rejectionReason: true,
              verifiedBankReference: true
            }
          }
        }
      }),
      this.db.paymentAttempt.count({ where }),
      this.db.paymentAttempt.groupBy({ by: ["status"], where: { provider: "MANUAL", registration: { eventId } }, _count: { _all: true } })
    ]);
    const counts = { PENDING_VERIFICATION: 0, PAID: 0, REJECTED: 0 };
    for (const row of grouped) if (row.status in counts) counts[row.status as keyof typeof counts] = row._count._all;
    const items: PaymentQueueItem[] = rows.map((row) => ({
      attemptId: row.id,
      status: row.status,
      amountIdr: row.amountIdr,
      provider: row.provider,
      updatedAt: row.updatedAt.toISOString(),
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      reviewReason: row.reviewReason,
      reviewedBy: row.reviewedBy?.email ?? null,
      registration: {
        publicRef: row.registration.publicRef,
        status: row.registration.status,
        categoryTitle: row.registration.category.title,
        categoryType: row.registration.category.type,
        teamName: row.registration.teamName,
        contactName: row.registration.contactName,
        members: row.registration.teamMembers.map((member) => member.name),
        email: row.registration.email,
        delegationType: row.registration.delegationType,
        institution: row.registration.institution,
        whatsapp: row.registration.whatsapp,
        createdAt: row.registration.createdAt.toISOString()
      },
      followProofs: row.registration.followProofs.map((proof) => ({ id: proof.id, account: proof.account, uploadedAt: proof.uploadedAt.toISOString() })),
      proofs: row.proofs.map((proof) => ({ ...proof, uploadedAt: proof.uploadedAt.toISOString() }))
    }));
    return { items, matched, counts };
  }

  /** Metadata needed to stream a proof to an authorized admin. */
  async proofFile(proofId: string): Promise<{ key: string; mimeType: string; originalName: string; registrationId: string } | null> {
    const proof = await this.db.paymentProof.findUnique({
      where: { id: proofId },
      select: { privateStorageKey: true, mimeType: true, originalName: true, paymentAttempt: { select: { registrationId: true } } }
    });
    return proof
      ? { key: proof.privateStorageKey, mimeType: proof.mimeType, originalName: proof.originalName, registrationId: proof.paymentAttempt.registrationId }
      : null;
  }

  /** Metadata needed to stream an Instagram follow screenshot to an authorized admin. */
  async followProofFile(id: string): Promise<{ key: string; mimeType: string; account: string; registrationId: string } | null> {
    const proof = await this.db.followProof.findUnique({ where: { id }, select: { privateStorageKey: true, mimeType: true, account: true, registrationId: true } });
    return proof ? { key: proof.privateStorageKey, mimeType: proof.mimeType, account: proof.account, registrationId: proof.registrationId } : null;
  }

  /** Locks the attempt and checks that `proofId` is its latest proof and still pending. */
  private async lockPending(tx: Parameters<Parameters<Database["$transaction"]>[0]>[0], decision: ReviewDecision) {
    await tx.$queryRaw`SELECT id FROM "PaymentAttempt" WHERE id = ${decision.attemptId}::uuid FOR UPDATE`;
    const attempt = await tx.paymentAttempt.findUnique({
      where: { id: decision.attemptId },
      select: {
        id: true,
        status: true,
        amountIdr: true,
        registration: { select: { id: true, status: true, publicRef: true } },
        proofs: { orderBy: { version: "desc" }, take: 1, select: { id: true, status: true, version: true } }
      }
    });
    if (!attempt) throw new AppError({ status: 404, code: "PAYMENT_NOT_FOUND", message: "Pembayaran tidak ditemukan." });
    if (attempt.status === "PAID") throw conflict("ALREADY_DECIDED", "Pembayaran ini sudah disetujui sebelumnya.");
    if (attempt.status !== "PENDING_VERIFICATION") throw conflict("ALREADY_DECIDED", "Pembayaran ini tidak sedang menunggu verifikasi (mungkin sudah diputuskan admin lain).");
    const latest = attempt.proofs[0];
    if (!latest || latest.id !== decision.proofId || latest.status !== "PENDING") {
      throw conflict("PROOF_OUTDATED", "Peserta sudah mengunggah bukti yang lebih baru. Muat ulang lalu periksa bukti terbaru.");
    }
    return attempt;
  }

  async approve(decision: ReviewDecision & { bankReference: string }): Promise<{ publicRef: string }> {
    const now = this.now();
    try {
      return await this.db.$transaction(async (tx) => {
        const attempt = await this.lockPending(tx, decision);
        if (attempt.registration.status !== "PENDING") {
          throw conflict("REGISTRATION_NOT_PENDING", "Status pendaftaran ini tidak bisa dikonfirmasi lagi. Periksa di menu Peserta.");
        }
        await tx.paymentProof.update({
          where: { id: decision.proofId },
          data: { status: "APPROVED", reviewedById: decision.adminId, reviewedAt: now, verifiedBankReference: decision.bankReference || null }
        });
        await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: "PAID", confirmedAt: now, reviewedById: decision.adminId, reviewReason: null, version: { increment: 1 } } });
        await tx.registration.update({ where: { id: attempt.registration.id }, data: { status: "CONFIRMED", confirmedAt: now, reservationExpiresAt: null } });
        // Same transaction: a confirmed payment always has exactly one valid ticket.
        const ticket = await issueTicketIn(tx, this.tickets, { registrationId: attempt.registration.id, now });
        // No separate "approved" email: the ticket email (queued by issueTicketIn) is the approval notice.
        await tx.auditLog.create({
          data: {
            actorId: decision.adminId,
            eventType: "PAYMENT_APPROVED",
            entityType: "PaymentAttempt",
            entityId: attempt.id,
            ...(decision.ipHash ? { ipHash: decision.ipHash } : {}),
            ...(decision.requestId ? { requestId: decision.requestId } : {}),
            oldValues: { status: "PENDING_VERIFICATION" },
            newValues: {
              status: "PAID",
              proofVersion: attempt.proofs[0]?.version ?? null,
              amountIdr: attempt.amountIdr,
              bankReference: decision.bankReference || null,
              ticketId: ticket.ticketId,
              ticketReissued: ticket.reissued
            }
          }
        });
        return { publicRef: attempt.registration.publicRef };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError({
          status: 409,
          code: "BANK_REFERENCE_USED",
          message: "Nomor referensi mutasi ini sudah dipakai untuk pembayaran lain.",
          fieldErrors: { bankReference: ["Sudah dipakai untuk pembayaran lain."] }
        });
      }
      throw error;
    }
  }

  async reject(decision: ReviewDecision & { reason: string }): Promise<{ publicRef: string; holdUntil: string }> {
    const now = this.now();
    const holdUntil = new Date(now.getTime() + this.holdMs);
    return this.db.$transaction(async (tx) => {
      const attempt = await this.lockPending(tx, decision);
      await tx.paymentProof.update({
        where: { id: decision.proofId },
        data: { status: "REJECTED", rejectionReason: decision.reason, reviewedById: decision.adminId, reviewedAt: now }
      });
      await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: "REJECTED", reviewReason: decision.reason, reviewedById: decision.adminId, version: { increment: 1 } } });
      // Resubmission window: the slot is held again for the normal payment period.
      await tx.registration.update({ where: { id: attempt.registration.id }, data: { reservationExpiresAt: holdUntil } });
      await tx.emailOutbox.upsert({
        where: { idempotencyKey: `payment-rejected:${decision.proofId}` },
        create: { registrationId: attempt.registration.id, kind: "PAYMENT_REJECTED", idempotencyKey: `payment-rejected:${decision.proofId}` },
        update: {}
      });
      await tx.auditLog.create({
        data: {
          actorId: decision.adminId,
          eventType: "PAYMENT_REJECTED",
          entityType: "PaymentAttempt",
          entityId: attempt.id,
          reason: decision.reason,
          ...(decision.ipHash ? { ipHash: decision.ipHash } : {}),
          ...(decision.requestId ? { requestId: decision.requestId } : {}),
          oldValues: { status: "PENDING_VERIFICATION" },
          newValues: { status: "REJECTED", proofVersion: attempt.proofs[0]?.version ?? null }
        }
      });
      return { publicRef: attempt.registration.publicRef, holdUntil: holdUntil.toISOString() };
    });
  }

  /**
   * Revokes a mistaken approval (owner decision 2026-12-07). Nothing is deleted: the attempt and its approved
   * proof become REJECTED with the reason, the registration goes back to PENDING with a fresh payment hold
   * (the participant may upload again), the bank reference is released, and an issued ticket is revoked.
   * Refused once the participant has checked in at the venue.
   */
  async revokeApproval(input: { attemptId: string; reason: string; adminId: string; ipHash?: string; requestId?: string }): Promise<{ publicRef: string; holdUntil: string }> {
    const now = this.now();
    const holdUntil = new Date(now.getTime() + this.holdMs);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "PaymentAttempt" WHERE id = ${input.attemptId}::uuid FOR UPDATE`;
      const attempt = await tx.paymentAttempt.findUnique({
        where: { id: input.attemptId },
        select: {
          id: true,
          status: true,
          registration: { select: { id: true, publicRef: true, status: true, ticket: { select: { id: true, status: true, attendance: { select: { id: true } } } } } },
          proofs: { where: { status: "APPROVED" }, orderBy: { version: "desc" }, take: 1, select: { id: true, version: true, verifiedBankReference: true } }
        }
      });
      if (!attempt) throw new AppError({ status: 404, code: "PAYMENT_NOT_FOUND", message: "Pembayaran tidak ditemukan." });
      if (attempt.status !== "PAID") throw conflict("NOT_APPROVED", "Hanya pembayaran yang sudah disetujui yang bisa dibatalkan.");
      if (attempt.registration.ticket?.attendance) {
        throw conflict("ALREADY_CHECKED_IN", "Peserta sudah check-in di lokasi. Pembatalan harus ditangani panitia secara langsung.");
      }
      const proof = attempt.proofs[0];
      const reason = `Persetujuan dibatalkan: ${input.reason}`;
      if (proof) {
        await tx.paymentProof.update({
          where: { id: proof.id },
          data: { status: "REJECTED", rejectionReason: reason, verifiedBankReference: null, reviewedById: input.adminId, reviewedAt: now }
        });
      }
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: "REJECTED", confirmedAt: null, reviewReason: reason, reviewedById: input.adminId, version: { increment: 1 } }
      });
      await tx.registration.update({
        where: { id: attempt.registration.id },
        data: { status: "PENDING", confirmedAt: null, reservationExpiresAt: holdUntil }
      });
      if (attempt.registration.ticket?.status === "ISSUED") {
        await tx.ticket.update({
          where: { id: attempt.registration.ticket.id },
          data: { status: "REVOKED", revokedAt: now, revokedById: input.adminId, revokeReason: reason }
        });
      }
      await tx.emailOutbox.upsert({
        where: { idempotencyKey: `payment-revoked:${attempt.id}:${proof?.id ?? "none"}` },
        create: { registrationId: attempt.registration.id, kind: "PAYMENT_REJECTED", idempotencyKey: `payment-revoked:${attempt.id}:${proof?.id ?? "none"}` },
        update: {}
      });
      await tx.auditLog.create({
        data: {
          actorId: input.adminId,
          eventType: "PAYMENT_APPROVAL_REVOKED",
          entityType: "PaymentAttempt",
          entityId: attempt.id,
          reason: input.reason,
          ...(input.ipHash ? { ipHash: input.ipHash } : {}),
          ...(input.requestId ? { requestId: input.requestId } : {}),
          oldValues: { status: "PAID", registrationStatus: attempt.registration.status, bankReference: proof?.verifiedBankReference ?? null, proofVersion: proof?.version ?? null },
          newValues: { status: "REJECTED", registrationStatus: "PENDING", ticketRevoked: attempt.registration.ticket?.status === "ISSUED" }
        }
      });
      return { publicRef: attempt.registration.publicRef, holdUntil: holdUntil.toISOString() };
    });
  }
}
