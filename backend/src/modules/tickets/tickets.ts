/**
 * Ticket issuance (F07-T01) — the single confirmation side effect shared by every payment provider.
 * Call `issueTicketIn` inside the transaction that confirms the payment: one ticket per registration
 * (unique `registrationId`), idempotent for an already issued ticket, and a revoked ticket is re-issued
 * with a NEW token (the old QR stops working). A ticket-delivery email is queued in the same transaction.
 */
import type { Database } from "../../infrastructure/prisma.js";
import { hashTicketToken, newTicketToken, type TicketCrypto } from "./ticket-crypto.js";

type Tx = Parameters<Parameters<Database["$transaction"]>[0]>[0];

export async function issueTicketIn(tx: Tx, crypto: TicketCrypto, input: { registrationId: string; now: Date }): Promise<{ ticketId: string; reissued: boolean; created: boolean }> {
  const existing = await tx.ticket.findUnique({ where: { registrationId: input.registrationId }, select: { id: true, status: true } });
  if (existing?.status === "ISSUED") return { ticketId: existing.id, reissued: false, created: false };

  const token = newTicketToken();
  const data = { tokenHash: hashTicketToken(token), encryptedToken: crypto.encrypt(token), status: "ISSUED" as const, issuedAt: input.now };
  const ticket = existing
    ? await tx.ticket.update({ where: { id: existing.id }, data: { ...data, revokedAt: null, revokedById: null, revokeReason: null }, select: { id: true } })
    : await tx.ticket.create({ data: { ...data, registrationId: input.registrationId }, select: { id: true } });
  const key = `ticket-delivery:${ticket.id}:${data.tokenHash.slice(0, 16)}`;
  await tx.emailOutbox.upsert({ where: { idempotencyKey: key }, create: { registrationId: input.registrationId, kind: "TICKET_DELIVERY", idempotencyKey: key }, update: {} });
  return { ticketId: ticket.id, reissued: Boolean(existing), created: !existing };
}
