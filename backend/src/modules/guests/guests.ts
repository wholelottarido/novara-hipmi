/**
 * Guest list (PROJECT_SPEC §5 & §8, F09-T02).
 *
 * Invited guests check in after a committee member verifies their identity. A guest with an email also
 * receives a QR invitation (OWN-1207-11): payload `HPG1.<token>`, only the token hash + an encrypted copy are
 * stored; the QR helps find the guest at the door but never replaces the identity check.
 * - One attendance per guest: `GuestAttendance.guestId` is UNIQUE, so two phones checking in the same
 *   guest at once produce exactly one record; the loser gets ALREADY_CHECKED_IN with the original time.
 * - The identity note (how identity was verified) is mandatory and stored with the attendance.
 * - Single-event MVP: operates on the most recently created event.
 * Guest names are personal data: never logged; audit stores ids only.
 */
import { randomBytes } from "node:crypto";
import type { GuestListQuery, GuestListView, GuestView } from "@hipmi/contracts";
import type { Database } from "../../infrastructure/prisma.js";
import { hashTicketToken, newTicketToken, type TicketCrypto } from "../tickets/ticket-crypto.js";

export interface NewGuest {
  name: string;
  invitationRef?: string | undefined;
  delegationInfo?: string | undefined;
  notes?: string | undefined;
  email?: string | undefined;
}

export type InviteGuestResult =
  | { kind: "queued"; guest: GuestView; rotated: boolean }
  | { kind: "already-queued"; guest: GuestView }
  | { kind: "no-email" }
  | { kind: "checked-in" }
  | { kind: "not-found" };

export type CreateGuestResult = { kind: "created"; guest: GuestView } | { kind: "duplicate-ref" } | { kind: "no-event" };
export type CheckInResult =
  | { kind: "checked-in"; guest: GuestView }
  | { kind: "already"; guest: GuestView }
  | { kind: "not-found" };

/** `blocked`: the guest is referenced by records that must not disappear silently (e.g. benefit redemptions). */
export type DeleteGuestResult = { kind: "deleted"; guest: GuestView } | { kind: "blocked" } | { kind: "not-found" };

export interface GuestRepository {
  /** null when no event exists yet. */
  list(query: GuestListQuery): Promise<GuestListView | null>;
  create(input: NewGuest): Promise<CreateGuestResult>;
  checkIn(input: { guestId: string; adminId: string; identityNote: string }): Promise<CheckInResult>;
  /** Removes a guest from the list, including a check-in (owner decision 2026-12-07); the audit keeps the trace. */
  remove(guestId: string): Promise<DeleteGuestResult>;
  /** (Re)send the QR invitation; a changed email issues a new QR so the previous one stops working. */
  invite(guestId: string, email: string | undefined): Promise<InviteGuestResult>;
}

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I to avoid misreading at the door

export function generateInvitationRef(): string {
  const bytes = randomBytes(6);
  let code = "";
  for (const byte of bytes) code += REF_ALPHABET[byte % REF_ALPHABET.length];
  return `TAMU-${code}`;
}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
const isForeignKeyViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2003";

const guestSelect = {
  id: true,
  invitationRef: true,
  name: true,
  delegationInfo: true,
  notes: true,
  email: true,
  attendance: { select: { checkedInAt: true, identityNote: true, checkedInBy: { select: { email: true } } } },
  emailOutbox: { where: { kind: "GUEST_INVITATION" as const }, orderBy: { createdAt: "desc" as const }, take: 1, select: { status: true, createdAt: true, sentAt: true, lastError: true } }
} as const;

type GuestRow = {
  id: string;
  invitationRef: string;
  name: string;
  delegationInfo: string | null;
  notes: string | null;
  email: string | null;
  attendance: { checkedInAt: Date; identityNote: string; checkedInBy: { email: string } } | null;
  emailOutbox: Array<{ status: "QUEUED" | "PROCESSING" | "SENT" | "FAILED" | "CANCELLED"; createdAt: Date; sentAt: Date | null; lastError: string | null }>;
};

function toView(row: GuestRow): GuestView {
  return {
    id: row.id,
    invitationRef: row.invitationRef,
    name: row.name,
    delegationInfo: row.delegationInfo,
    notes: row.notes,
    email: row.email,
    invite: row.emailOutbox[0]
      ? {
          status: row.emailOutbox[0].status,
          at: (row.emailOutbox[0].sentAt ?? row.emailOutbox[0].createdAt).toISOString(),
          lastError: row.emailOutbox[0].lastError,
          // Development: recipients outside EMAIL_DEV_ALLOWLIST only get a local preview (never a real email).
          previewOnly: row.emailOutbox[0].status === "SENT" && (row.emailOutbox[0].lastError ?? "").startsWith("Pratinjau")
        }
      : null,
    checkIn: row.attendance
      ? { at: row.attendance.checkedInAt.toISOString(), by: row.attendance.checkedInBy.email, identityNote: row.attendance.identityNote }
      : null
  };
}

type Tx = Parameters<Parameters<Database["$transaction"]>[0]>[0];

export class PrismaGuestRepository implements GuestRepository {
  constructor(
    private readonly db: Database,
    /** Encrypts invitation QR tokens; without it guests are stored without invitations. */
    private readonly crypto?: TicketCrypto
  ) {}

  /** New invitation token + queued email for `guestId`, inside the caller's transaction. */
  private async issueInvite(tx: Tx, guestId: string, rotate: boolean): Promise<void> {
    if (!this.crypto) throw new Error("Ticket crypto belum dikonfigurasi untuk undangan tamu.");
    if (rotate) {
      const token = newTicketToken();
      await tx.guest.update({ where: { id: guestId }, data: { inviteTokenHash: hashTicketToken(token), encryptedInviteToken: this.crypto.encrypt(token) } });
    }
    await tx.emailOutbox.create({ data: { guestId, kind: "GUEST_INVITATION", idempotencyKey: `guest-invitation:${guestId}:${Date.now()}:${newTicketToken().slice(0, 8)}` } });
  }

  private latestEvent() {
    return this.db.event.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, slug: true, title: true } });
  }

  async list(query: GuestListQuery): Promise<GuestListView | null> {
    const event = await this.latestEvent();
    if (!event) return null;
    const search = query.q
      ? { OR: [{ name: { contains: query.q, mode: "insensitive" as const } }, { invitationRef: { contains: query.q, mode: "insensitive" as const } }, { delegationInfo: { contains: query.q, mode: "insensitive" as const } }] }
      : {};
    const status = query.status === "checked-in" ? { attendance: { isNot: null } } : query.status === "pending" ? { attendance: { is: null } } : {};
    const where = { eventId: event.id, ...search, ...status };
    const [rows, matched, all, checkedIn] = await Promise.all([
      this.db.guest.findMany({ where, select: guestSelect, orderBy: [{ name: "asc" }, { id: "asc" }], skip: query.offset, take: query.limit }),
      this.db.guest.count({ where }),
      this.db.guest.count({ where: { eventId: event.id } }),
      this.db.guest.count({ where: { eventId: event.id, attendance: { isNot: null } } })
    ]);
    return { event: { slug: event.slug, title: event.title }, items: rows.map(toView), matched, totals: { all, checkedIn } };
  }

  async create(input: NewGuest): Promise<CreateGuestResult> {
    const event = await this.latestEvent();
    if (!event) return { kind: "no-event" };
    const data = {
      eventId: event.id,
      name: input.name,
      delegationInfo: input.delegationInfo ?? null,
      notes: input.notes ?? null,
      email: input.email ?? null
    };
    // Guest + (if an email is given) its invitation token and queued email in one transaction.
    const createWith = (invitationRef: string) =>
      this.db.$transaction(async (tx) => {
        const created = await tx.guest.create({ data: { ...data, invitationRef }, select: { id: true } });
        if (input.email && this.crypto) await this.issueInvite(tx, created.id, true);
        return toView(await tx.guest.findUniqueOrThrow({ where: { id: created.id }, select: guestSelect }));
      });
    if (input.invitationRef) {
      try {
        return { kind: "created", guest: await createWith(input.invitationRef) };
      } catch (error) {
        if (isUniqueViolation(error)) return { kind: "duplicate-ref" };
        throw error;
      }
    }
    // Generated codes: retry on the (very unlikely) collision.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return { kind: "created", guest: await createWith(generateInvitationRef()) };
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new Error("Gagal membuat kode undangan unik.");
  }

  async checkIn(input: { guestId: string; adminId: string; identityNote: string }): Promise<CheckInResult> {
    const event = await this.latestEvent();
    if (!event) return { kind: "not-found" };
    const guest = await this.db.guest.findFirst({ where: { id: input.guestId, eventId: event.id }, select: guestSelect });
    if (!guest) return { kind: "not-found" };
    if (guest.attendance) return { kind: "already", guest: toView(guest) };
    try {
      await this.db.guestAttendance.create({ data: { guestId: guest.id, checkedInById: input.adminId, identityNote: input.identityNote } });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.db.guest.findUniqueOrThrow({ where: { id: guest.id }, select: guestSelect });
      return { kind: "already", guest: toView(winner) };
    }
    return { kind: "checked-in", guest: toView(await this.db.guest.findUniqueOrThrow({ where: { id: guest.id }, select: guestSelect })) };
  }

  async remove(guestId: string): Promise<DeleteGuestResult> {
    const event = await this.latestEvent();
    if (!event) return { kind: "not-found" };
    const guest = await this.db.guest.findFirst({ where: { id: guestId, eventId: event.id }, select: guestSelect });
    if (!guest) return { kind: "not-found" };
    try {
      // One transaction: the attendance (if any) and the guest go together; a check-in racing this request
      // either commits first (and is deleted with the guest) or fails on the foreign key afterwards.
      const deleted = await this.db.$transaction(async (tx) => {
        await tx.guestAttendance.deleteMany({ where: { guestId: guest.id } });
        return tx.guest.deleteMany({ where: { id: guest.id } });
      });
      if (deleted.count === 0) return { kind: "not-found" };
    } catch (error) {
      if (isForeignKeyViolation(error)) return { kind: "blocked" };
      throw error;
    }
    // Returned view still carries the check-in that was removed, for the audit trail.
    return { kind: "deleted", guest: toView(guest) };
  }

  async invite(guestId: string, email: string | undefined): Promise<InviteGuestResult> {
    const event = await this.latestEvent();
    if (!event) return { kind: "not-found" };
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Guest" WHERE id = ${guestId}::uuid FOR UPDATE`;
      const guest = await tx.guest.findFirst({ where: { id: guestId, eventId: event.id }, select: { id: true, email: true, inviteTokenHash: true, attendance: { select: { id: true } } } });
      if (!guest) return { kind: "not-found" as const };
      if (guest.attendance) return { kind: "checked-in" as const };
      const target = email ?? guest.email;
      if (!target) return { kind: "no-email" as const };
      const changed = Boolean(email && email !== guest.email);
      // A double click does not queue two emails while one is still waiting (unless the address changed).
      const pending = await tx.emailOutbox.findFirst({ where: { guestId, kind: "GUEST_INVITATION", status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
      if (pending && !changed) {
        return { kind: "already-queued" as const, guest: toView(await tx.guest.findUniqueOrThrow({ where: { id: guestId }, select: guestSelect })) };
      }
      if (pending) await tx.emailOutbox.update({ where: { id: pending.id }, data: { status: "CANCELLED", lastError: "Diganti: email tamu diubah" } });
      if (changed) await tx.guest.update({ where: { id: guestId }, data: { email: target } });
      const rotate = changed || !guest.inviteTokenHash;
      await this.issueInvite(tx, guestId, rotate);
      return { kind: "queued" as const, rotated: rotate, guest: toView(await tx.guest.findUniqueOrThrow({ where: { id: guestId }, select: guestSelect })) };
    });
  }
}
