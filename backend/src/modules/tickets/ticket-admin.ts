/**
 * Admin ticket management (PROJECT_SPEC §7): delivery status, resend, reissue.
 *
 * - Resend queues TICKET_RESEND for a valid ticket; a ticket email still waiting is not queued twice.
 * - Reissue replaces the QR token atomically (old QR stops working at once), cancels ticket emails still
 *   waiting, and queues a fresh delivery. Not allowed after check-in (the attendance belongs to that ticket)
 *   or for revoked tickets (those follow the payment decision).
 * - "Delivered" means really sent; a development preview (recipient outside the allowlist) is not delivered.
 */
import type { TicketDeliveryState, TicketListItem, TicketListQuery, TicketListView } from "@hipmi/contracts";
import type { Database } from "../../infrastructure/prisma.js";
import { hashTicketToken, newTicketToken, type TicketCrypto } from "./ticket-crypto.js";

type Tx = Parameters<Parameters<Database["$transaction"]>[0]>[0];

const TICKET_KINDS = ["TICKET_DELIVERY" as const, "TICKET_RESEND" as const];
const PREVIEW_PREFIX = "Pratinjau";

export type ResendTicketResult = { kind: "queued" } | { kind: "already-queued" } | { kind: "no-ticket" } | { kind: "not-found" };
export type ReissueTicketResult = { kind: "reissued"; publicRef: string } | { kind: "checked-in" } | { kind: "no-ticket" } | { kind: "not-found" };

/** Ticket email really sent (not a local preview). */
const deliveredEmail = {
  kind: { in: TICKET_KINDS },
  status: "SENT" as const,
  OR: [{ lastError: null }, { NOT: { lastError: { startsWith: PREVIEW_PREFIX } } }]
};

async function latestEventId(db: Database | Tx): Promise<string | null> {
  const event = await db.event.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true } });
  return event?.id ?? null;
}

/** Shared by the Peserta and Tiket menus. */
export async function queueTicketResend(db: Database, registrationId: string, now: Date): Promise<ResendTicketResult> {
  const eventId = await latestEventId(db);
  if (!eventId) return { kind: "not-found" };
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Registration" WHERE id = ${registrationId}::uuid FOR UPDATE`;
    const row = await tx.registration.findFirst({ where: { id: registrationId, eventId }, select: { status: true, ticket: { select: { id: true, status: true } } } });
    if (!row) return { kind: "not-found" as const };
    if (row.status !== "CONFIRMED" || row.ticket?.status !== "ISSUED") return { kind: "no-ticket" as const };
    const pending = await tx.emailOutbox.findFirst({
      where: { registrationId, kind: { in: TICKET_KINDS }, status: { in: ["QUEUED", "PROCESSING"] } },
      select: { id: true }
    });
    if (pending) return { kind: "already-queued" as const };
    await tx.emailOutbox.create({ data: { registrationId, kind: "TICKET_RESEND", idempotencyKey: `ticket-resend:${row.ticket.id}:${now.getTime()}` } });
    return { kind: "queued" as const };
  });
}

function deliveryOf(row: { status: string; createdAt: Date; sentAt: Date | null; attempts: number; lastError: string | null } | undefined): TicketListItem["delivery"] {
  if (!row) return { state: "NONE", at: null, attempts: 0, lastError: null };
  const preview = row.status === "SENT" && (row.lastError ?? "").startsWith(PREVIEW_PREFIX);
  const state: TicketDeliveryState = preview
    ? "PREVIEW"
    : row.status === "SENT"
      ? "SENT"
      : row.status === "FAILED"
        ? "FAILED"
        : row.status === "CANCELLED"
          ? "CANCELLED"
          : "QUEUED";
  return {
    state,
    at: (row.sentAt ?? row.createdAt).toISOString(),
    attempts: row.attempts,
    lastError: state === "FAILED" || state === "CANCELLED" ? row.lastError : null
  };
}

export class TicketAdminService {
  private readonly now: () => Date;

  constructor(
    private readonly db: Database,
    private readonly crypto: TicketCrypto,
    options: { now?: () => Date } = {}
  ) {
    this.now = options.now ?? (() => new Date());
  }

  async list(query: TicketListQuery): Promise<TicketListView | null> {
    const event = await this.db.event.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, technicalMeetingAt: true } });
    if (!event) return null;
    const scope = { registration: { eventId: event.id } };
    const q = query.q;
    const search = q
      ? {
          registration: {
            eventId: event.id,
            OR: [
              { publicRef: { contains: q, mode: "insensitive" as const } },
              { contactName: { contains: q, mode: "insensitive" as const } },
              { teamName: { contains: q, mode: "insensitive" as const } },
              { email: { contains: q, mode: "insensitive" as const } }
            ]
          }
        }
      : scope;
    // Already at the venue = the ticket did its job; only people still to come need the email.
    const undelivered = { status: "ISSUED" as const, attendance: { is: null }, registration: { emailOutbox: { none: deliveredEmail } } };
    const filter =
      query.status === "undelivered"
        ? undelivered
        : query.status === "checked-in"
          ? { attendance: { isNot: null } }
          : query.status === "revoked"
            ? { status: "REVOKED" as const }
            : {};
    const where = { AND: [search, filter] };

    const [rows, matched, issued, delivered, undeliveredCount, failed, checkedIn, revoked] = await Promise.all([
      this.db.ticket.findMany({
        where,
        orderBy: [{ issuedAt: "desc" }, { id: "asc" }],
        skip: query.offset,
        take: query.limit,
        select: {
          status: true,
          issuedAt: true,
          revokedAt: true,
          revokeReason: true,
          attendance: { select: { checkedInAt: true, checkedInBy: { select: { email: true } } } },
          registration: {
            select: {
              id: true,
              publicRef: true,
              teamName: true,
              contactName: true,
              email: true,
              category: { select: { type: true, title: true } },
              emailOutbox: {
                where: { kind: { in: TICKET_KINDS } },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { status: true, createdAt: true, sentAt: true, attempts: true, lastError: true }
              }
            }
          }
        }
      }),
      this.db.ticket.count({ where }),
      this.db.ticket.count({ where: { ...scope, status: "ISSUED" } }),
      this.db.ticket.count({ where: { AND: [scope, { status: "ISSUED", registration: { emailOutbox: { some: deliveredEmail } } }] } }),
      this.db.ticket.count({ where: { AND: [scope, undelivered] } }),
      this.db.ticket.count({ where: { AND: [scope, undelivered, { registration: { emailOutbox: { some: { kind: { in: TICKET_KINDS }, status: "FAILED" } } } }] } }),
      this.db.ticket.count({ where: { ...scope, attendance: { isNot: null } } }),
      this.db.ticket.count({ where: { ...scope, status: "REVOKED" } })
    ]);

    return {
      items: rows.map((row) => ({
        registrationId: row.registration.id,
        publicRef: row.registration.publicRef,
        name: row.registration.teamName ?? row.registration.contactName,
        contactName: row.registration.contactName,
        email: row.registration.email,
        category: row.registration.category,
        ticket: { status: row.status, issuedAt: row.issuedAt.toISOString(), revokedAt: row.revokedAt?.toISOString() ?? null, revokeReason: row.revokeReason },
        delivery: deliveryOf(row.registration.emailOutbox[0]),
        checkIn: row.attendance ? { at: row.attendance.checkedInAt.toISOString(), by: row.attendance.checkedInBy.email } : null
      })),
      matched,
      stats: { issued, delivered, undelivered: undeliveredCount, failed, checkedIn, revoked },
      technicalMeetingAt: event.technicalMeetingAt?.toISOString() ?? null
    };
  }

  resend(registrationId: string): Promise<ResendTicketResult> {
    return queueTicketResend(this.db, registrationId, this.now());
  }

  async reissue(registrationId: string): Promise<ReissueTicketResult> {
    const eventId = await latestEventId(this.db);
    if (!eventId) return { kind: "not-found" };
    const now = this.now();
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Ticket" WHERE "registrationId" = ${registrationId}::uuid FOR UPDATE`;
      const row = await tx.registration.findFirst({
        where: { id: registrationId, eventId },
        select: { publicRef: true, status: true, ticket: { select: { id: true, status: true, attendance: { select: { id: true } } } } }
      });
      if (!row) return { kind: "not-found" as const };
      if (row.status !== "CONFIRMED" || row.ticket?.status !== "ISSUED") return { kind: "no-ticket" as const };
      if (row.ticket.attendance) return { kind: "checked-in" as const };
      const token = newTicketToken();
      const tokenHash = hashTicketToken(token);
      await tx.ticket.update({ where: { id: row.ticket.id }, data: { tokenHash, encryptedToken: this.crypto.encrypt(token), issuedAt: now } });
      await tx.emailOutbox.updateMany({
        where: { registrationId, kind: { in: TICKET_KINDS }, status: "QUEUED" },
        data: { status: "CANCELLED", lastError: "Diganti: QR diterbitkan ulang" }
      });
      await tx.emailOutbox.create({ data: { registrationId, kind: "TICKET_DELIVERY", idempotencyKey: `ticket-delivery:${row.ticket.id}:${tokenHash.slice(0, 16)}` } });
      return { kind: "reissued" as const, publicRef: row.publicRef };
    });
  }
}
