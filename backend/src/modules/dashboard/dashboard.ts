/**
 * Admin overview (F08-T01). Composes the same services the detail menus use, so the numbers on the
 * overview always match Peserta / Tiket / Pengaturan acara. Revenue counts verified (PAID) payments only.
 * Door-only sessions receive attendance numbers and nothing else.
 */
import type { AdminDashboardView } from "@hipmi/contracts";
import type { Database } from "../../infrastructure/prisma.js";
import type { EventSettingsRepository } from "../event-settings/event-settings.js";
import type { ParticipantService } from "../participants/participants.js";
import type { TicketAdminService } from "../tickets/ticket-admin.js";

export class DashboardService {
  private readonly now: () => Date;

  constructor(
    private readonly db: Database,
    private readonly deps: { eventSettings: EventSettingsRepository; participants: ParticipantService; tickets: TicketAdminService },
    options: { now?: () => Date } = {}
  ) {
    this.now = options.now ?? (() => new Date());
  }

  async read(scope: "full" | "door"): Promise<AdminDashboardView | null> {
    const event = await this.db.event.findFirst({
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, status: true, eventDate: true, venue: true, technicalMeetingAt: true, paymentSettings: { select: { activeMode: true } } }
    });
    if (!event) return null;
    const eventId = event.id;

    const [participantsCheckedIn, participantsExpected, guestsTotal, guestsCheckedIn] = await Promise.all([
      this.db.attendance.count({ where: { ticket: { registration: { eventId } } } }),
      this.db.registration.count({ where: { eventId, status: "CONFIRMED" } }),
      this.db.guest.count({ where: { eventId } }),
      this.db.guest.count({ where: { eventId, attendance: { isNot: null } } })
    ]);
    const base = {
      scope,
      event: {
        title: event.title,
        status: event.status,
        eventDate: event.eventDate?.toISOString() ?? null,
        venue: event.venue,
        technicalMeetingAt: event.technicalMeetingAt?.toISOString() ?? null
      },
      attendance: { participants: { checkedIn: participantsCheckedIn, expected: participantsExpected }, guests: { checkedIn: guestsCheckedIn, total: guestsTotal } }
    };
    if (scope === "door") return { ...base, full: null };

    const now = this.now();
    const [settings, people, tickets, paid, pending, oldest, failedEmails] = await Promise.all([
      this.deps.eventSettings.read(now),
      this.deps.participants.list({ q: "", status: "all", category: "all", offset: 0, limit: 5 }),
      this.deps.tickets.list({ q: "", status: "all", offset: 0, limit: 1 }),
      this.db.paymentAttempt.aggregate({ where: { status: "PAID", registration: { eventId } }, _sum: { amountIdr: true } }),
      this.db.paymentAttempt.aggregate({ where: { status: "PENDING_VERIFICATION", registration: { eventId } }, _sum: { amountIdr: true }, _count: { _all: true } }),
      this.db.paymentAttempt.findFirst({ where: { status: "PENDING_VERIFICATION", registration: { eventId } }, orderBy: { updatedAt: "asc" }, select: { updatedAt: true } }),
      this.db.emailOutbox.count({ where: { status: "FAILED", OR: [{ registration: { eventId } }, { guest: { eventId } }] } })
    ]);

    const counts = new Map(people?.stats.categories.map((row) => [row.type, row]) ?? []);
    return {
      ...base,
      full: {
        paymentMode: event.paymentSettings?.activeMode ?? "MANUAL",
        categories: (settings?.categories ?? []).map((category) => ({
          type: category.type,
          title: category.title,
          active: category.active,
          state: category.state,
          priceIdr: category.priceIdr,
          quota: category.quota,
          confirmed: counts.get(category.type)?.confirmed ?? 0,
          held: counts.get(category.type)?.held ?? 0,
          remaining: category.remaining
        })),
        revenue: {
          verifiedIdr: paid._sum.amountIdr ?? 0,
          pendingIdr: pending._sum.amountIdr ?? 0,
          pendingCount: pending._count._all,
          oldestPendingAt: oldest?.updatedAt.toISOString() ?? null
        },
        registrations: {
          total: people?.stats.total ?? 0,
          awaitingPayment: people?.stats.awaitingPayment ?? 0,
          awaitingReview: people?.stats.awaitingReview ?? 0,
          confirmed: people?.stats.confirmed ?? 0
        },
        tickets: {
          issued: tickets?.stats.issued ?? 0,
          delivered: tickets?.stats.delivered ?? 0,
          undelivered: tickets?.stats.undelivered ?? 0,
          failed: tickets?.stats.failed ?? 0
        },
        failedEmails,
        recent: people?.items ?? []
      }
    };
  }
}
