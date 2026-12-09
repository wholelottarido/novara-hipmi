/**
 * Door check-in (F09-T01, PROJECT_SPEC §8).
 *
 * - `resolve` only reads: it tells the door who a code belongs to and whether entry is allowed.
 * - `confirm` resolves the code again on the server (the client never supplies ids) and records attendance.
 * - Participant: one attendance per ticket (`Attendance.ticketId` UNIQUE) — two phones scanning the same QR
 *   at once produce exactly one record; the loser gets ALREADY_CHECKED_IN with the original time and staff.
 * - Only an ISSUED ticket of a CONFIRMED registration is accepted; revoked QR codes and unpaid registrations
 *   are rejected. Guests always need an identity note (the QR only finds them on the list); a participant
 *   found by typing the registration number needs one too.
 * - `undo` (OWN-1209-3) removes a wrong attendance under the same row lock: ADMIN/DEVELOPER any time, SCANNER
 *   only its own check-in within SCANNER_UNDO_WINDOW_MINUTES; never once a benefit was taken.
 * Personal data never goes to logs; the audit stores ids, verdicts and the identity note only.
 */
import { SCANNER_UNDO_WINDOW_MINUTES, type AdminRole, type CheckInScanView, type CheckInSubjectView, type CheckInVerdict } from "@hipmi/contracts";
import type { Database } from "../../infrastructure/prisma.js";
import type { GuestRepository } from "../guests/guests.js";
import { GUEST_PREFIX, hashTicketToken, TICKET_PREFIX } from "../tickets/ticket-crypto.js";

export type ParsedCode =
  | { kind: "participant-token"; tokenHash: string }
  | { kind: "guest-token"; tokenHash: string }
  | { kind: "participant-ref"; publicRef: string }
  | { kind: "guest-ref"; invitationRef: string }
  | { kind: "invalid" };

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Accepts QR payloads and typed codes; tolerant of spaces and case in typed codes. */
export function parseCheckInCode(raw: string): ParsedCode {
  const code = raw.trim();
  const prefix = code.slice(0, 5).toUpperCase();
  if (prefix === TICKET_PREFIX || prefix === GUEST_PREFIX) {
    const token = code.slice(5);
    if (!TOKEN_PATTERN.test(token)) return { kind: "invalid" };
    return prefix === TICKET_PREFIX ? { kind: "participant-token", tokenHash: hashTicketToken(token) } : { kind: "guest-token", tokenHash: hashTicketToken(token) };
  }
  const typed = code.replace(/\s+/g, "").toUpperCase();
  if (/^REG-[A-Z0-9]{8}$/.test(typed)) return { kind: "participant-ref", publicRef: typed };
  if (/^[A-Z0-9-]{1,32}$/.test(typed)) return { kind: "guest-ref", invitationRef: typed };
  return { kind: "invalid" };
}

export interface ResolvedCheckIn {
  view: CheckInScanView;
  /** Internal ids used by `confirm`; never sent to the client. */
  ticketId: string | null;
  guestId: string | null;
  registrationId: string | null;
}

export type ConfirmResult =
  | { kind: "checked-in"; resolved: ResolvedCheckIn }
  | { kind: "rejected"; resolved: ResolvedCheckIn }
  | { kind: "identity-required"; resolved: ResolvedCheckIn };

export type UndoCheckInResult =
  | { kind: "undone"; resolved: ResolvedCheckIn; previous: { checkedInAt: Date; checkedInById: string } }
  | { kind: "not-found" | "not-checked-in" | "benefit-taken" | "not-allowed"; resolved: ResolvedCheckIn };

const attendanceFacts = { id: true, checkedInAt: true, checkedInById: true } as const;

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";

const notFound = (method: "qr" | "manual"): ResolvedCheckIn => ({
  view: { verdict: "NOT_FOUND", method, requiresIdentityNote: false, subject: null, checkIn: null },
  ticketId: null,
  guestId: null,
  registrationId: null
});

const registrationSelect = {
  id: true,
  publicRef: true,
  status: true,
  teamName: true,
  contactName: true,
  institution: true,
  delegationType: true,
  category: { select: { type: true, title: true } },
  teamMembers: { orderBy: { sortOrder: "asc" as const }, select: { name: true } },
  ticket: {
    select: {
      id: true,
      status: true,
      attendance: { select: { checkedInAt: true, checkedInBy: { select: { email: true } } } }
    }
  }
} as const;

type RegistrationRow = {
  id: string;
  publicRef: string;
  status: string;
  teamName: string | null;
  contactName: string;
  institution: string | null;
  delegationType: "HIPMI_PT" | "EXTERNAL";
  category: { type: "TOURNAMENT" | "FUN_MATCH"; title: string };
  teamMembers: Array<{ name: string }>;
  ticket: { id: string; status: "ISSUED" | "REVOKED"; attendance: { checkedInAt: Date; checkedInBy: { email: string } } | null } | null;
};

const guestSelect = {
  id: true,
  invitationRef: true,
  name: true,
  delegationInfo: true,
  attendance: { select: { checkedInAt: true, identityNote: true, checkedInBy: { select: { email: true } } } }
} as const;

type GuestRow = {
  id: string;
  invitationRef: string;
  name: string;
  delegationInfo: string | null;
  attendance: { checkedInAt: Date; identityNote: string; checkedInBy: { email: string } } | null;
};

function delegationOf(row: RegistrationRow): string {
  const type = row.delegationType === "HIPMI_PT" ? "HIPMI PT" : "Eksternal";
  return row.institution ? `${type} · ${row.institution}` : type;
}

function participantSubject(row: RegistrationRow): CheckInSubjectView {
  return {
    kind: "participant",
    ref: row.publicRef,
    name: row.teamName ?? row.contactName,
    contactName: row.contactName,
    category: row.category,
    members: row.teamMembers.map((member) => member.name),
    delegation: delegationOf(row)
  };
}

function participantResolved(row: RegistrationRow, method: "qr" | "manual", viaTokenOfRevoked = false): ResolvedCheckIn {
  const ticket = row.ticket;
  let verdict: CheckInVerdict;
  if (ticket?.attendance) verdict = "ALREADY_CHECKED_IN";
  else if (viaTokenOfRevoked || ticket?.status === "REVOKED") verdict = "TICKET_REVOKED";
  else if (!ticket || row.status !== "CONFIRMED") verdict = "NOT_PAID";
  else verdict = "READY";
  return {
    view: {
      verdict,
      method,
      requiresIdentityNote: method === "manual",
      subject: participantSubject(row),
      checkIn: ticket?.attendance ? { at: ticket.attendance.checkedInAt.toISOString(), by: ticket.attendance.checkedInBy.email, identityNote: null } : null
    },
    ticketId: verdict === "READY" ? (ticket?.id ?? null) : null,
    guestId: null,
    registrationId: row.id
  };
}

function guestResolved(row: GuestRow, method: "qr" | "manual"): ResolvedCheckIn {
  return {
    view: {
      verdict: row.attendance ? "ALREADY_CHECKED_IN" : "READY",
      method,
      requiresIdentityNote: true,
      subject: { kind: "guest", ref: row.invitationRef, name: row.name, contactName: null, category: null, members: [], delegation: row.delegationInfo },
      checkIn: row.attendance ? { at: row.attendance.checkedInAt.toISOString(), by: row.attendance.checkedInBy.email, identityNote: row.attendance.identityNote } : null
    },
    ticketId: null,
    guestId: row.id,
    registrationId: null
  };
}

export class CheckInService {
  private readonly now: () => Date;

  constructor(
    private readonly db: Database,
    private readonly guests: GuestRepository,
    options: { now?: () => Date } = {}
  ) {
    this.now = options.now ?? (() => new Date());
  }

  private async latestEventId(): Promise<string | null> {
    const event = await this.db.event.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true } });
    return event?.id ?? null;
  }

  async resolve(code: string): Promise<ResolvedCheckIn> {
    const parsed = parseCheckInCode(code);
    const method = parsed.kind === "participant-token" || parsed.kind === "guest-token" ? "qr" : "manual";
    if (parsed.kind === "invalid") return notFound("manual");
    const eventId = await this.latestEventId();
    if (!eventId) return notFound(method);

    if (parsed.kind === "participant-token") {
      const ticket = await this.db.ticket.findUnique({ where: { tokenHash: parsed.tokenHash }, select: { status: true, registration: { select: { eventId: true, ...registrationSelect } } } });
      if (!ticket || ticket.registration.eventId !== eventId) return notFound(method);
      return participantResolved(ticket.registration, method, ticket.status === "REVOKED");
    }
    if (parsed.kind === "participant-ref") {
      const registration = await this.db.registration.findFirst({ where: { publicRef: parsed.publicRef, eventId }, select: registrationSelect });
      return registration ? participantResolved(registration, method) : notFound(method);
    }
    const guest =
      parsed.kind === "guest-token"
        ? await this.db.guest.findFirst({ where: { inviteTokenHash: parsed.tokenHash, eventId }, select: guestSelect })
        : await this.db.guest.findFirst({ where: { invitationRef: parsed.invitationRef, eventId }, select: guestSelect });
    return guest ? guestResolved(guest, method) : notFound(method);
  }

  async confirm(input: { code: string; identityNote: string | undefined; adminId: string }): Promise<ConfirmResult> {
    const resolved = await this.resolve(input.code);
    if (resolved.view.verdict !== "READY") return { kind: "rejected", resolved };
    if (resolved.view.requiresIdentityNote && (!input.identityNote || input.identityNote.length < 3)) return { kind: "identity-required", resolved };

    if (resolved.guestId) {
      const result = await this.guests.checkIn({ guestId: resolved.guestId, adminId: input.adminId, identityNote: input.identityNote ?? "" });
      const again = await this.resolve(input.code);
      if (result.kind === "checked-in") return { kind: "checked-in", resolved: again };
      return { kind: "rejected", resolved: again.view.verdict === "READY" ? notFound(again.view.method) : again };
    }

    if (!resolved.ticketId) return { kind: "rejected", resolved };
    try {
      await this.db.$transaction(async (tx) => {
        // Re-check under a row lock: a revoke or a concurrent scan cannot slip between resolve and insert.
        await tx.$queryRaw`SELECT id FROM "Ticket" WHERE id = ${resolved.ticketId}::uuid FOR UPDATE`;
        const ticket = await tx.ticket.findUnique({ where: { id: resolved.ticketId as string }, select: { status: true, registration: { select: { status: true } } } });
        if (ticket?.status !== "ISSUED" || ticket.registration.status !== "CONFIRMED") throw new TicketChanged();
        await tx.attendance.create({ data: { ticketId: resolved.ticketId as string, checkedInById: input.adminId } });
      });
    } catch (error) {
      if (!(error instanceof TicketChanged) && !isUniqueViolation(error)) throw error;
      return { kind: "rejected", resolved: await this.resolve(input.code) };
    }
    const done = await this.resolve(input.code);
    return { kind: "checked-in", resolved: done };
  }

  /** Remove a wrong check-in so the person can be scanned again. The caller audits the result. */
  async undo(input: { code: string; adminId: string; role: AdminRole }): Promise<UndoCheckInResult> {
    const resolved = await this.resolve(input.code);
    const { registrationId, guestId } = resolved;
    if (!registrationId && !guestId) return { kind: "not-found", resolved };
    const now = this.now();

    const outcome = await this.db.$transaction(async (tx) => {
      let attendance: { id: string; checkedInAt: Date; checkedInById: string } | null;
      let benefits: number;
      if (guestId) {
        await tx.$queryRaw`SELECT id FROM "Guest" WHERE id = ${guestId}::uuid FOR UPDATE`;
        attendance = await tx.guestAttendance.findUnique({ where: { guestId }, select: attendanceFacts });
        benefits = await tx.benefitRedemption.count({ where: { guestId } });
      } else {
        const ticket = await tx.ticket.findUnique({ where: { registrationId: registrationId as string }, select: { id: true } });
        if (!ticket) return { kind: "not-checked-in" as const };
        // Same lock as `confirm`: an undo and a scan of the same ticket never interleave.
        await tx.$queryRaw`SELECT id FROM "Ticket" WHERE id = ${ticket.id}::uuid FOR UPDATE`;
        attendance = await tx.attendance.findUnique({ where: { ticketId: ticket.id }, select: attendanceFacts });
        benefits = await tx.benefitRedemption.count({ where: { registrationId: registrationId as string } });
      }
      if (!attendance) return { kind: "not-checked-in" as const };
      if (benefits > 0) return { kind: "benefit-taken" as const };
      const age = now.getTime() - attendance.checkedInAt.getTime();
      if (input.role === "SCANNER" && (attendance.checkedInById !== input.adminId || age > SCANNER_UNDO_WINDOW_MINUTES * 60_000)) {
        return { kind: "not-allowed" as const };
      }
      if (guestId) await tx.guestAttendance.delete({ where: { id: attendance.id } });
      else await tx.attendance.delete({ where: { id: attendance.id } });
      return { kind: "undone" as const, previous: { checkedInAt: attendance.checkedInAt, checkedInById: attendance.checkedInById } };
    });

    const after = await this.resolve(input.code);
    return outcome.kind === "undone" ? { kind: "undone", resolved: after, previous: outcome.previous } : { kind: outcome.kind, resolved: after };
  }
}

class TicketChanged extends Error {
  constructor() {
    super("Ticket state changed during check-in");
  }
}
