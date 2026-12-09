/**
 * Event & category settings (F08-T03) and the public event view for the landing cards (F05-T01).
 *
 * Registration availability is computed here, on the server, from one source of truth:
 * - DRAFT event        → "upcoming" (and the public view hides prices/quotas entirely),
 * - CLOSED event       → "closed",
 * - category inactive  → "closed" (admin closed it manually),
 * - used >= quota      → "full" (automatic, no admin action needed),
 * - otherwise          → "open".
 * "Used" counts CONFIRMED, NEEDS_REVIEW and PENDING registrations whose reservation has not expired.
 * Price/quota edits never touch existing registrations: they keep their price/mode snapshots.
 */
import type {
  AdminCategoryView,
  AdminEventSettingsView,
  CategoryAvailability,
  CategoryUpdateRequest,
  EventExtrasUpdateRequest,
  EventScheduleUpdateRequest,
  EventScheduleView,
  EventStatusName,
  PublicEventView,
  RegistrationState
} from "@hipmi/contracts";
import { isGoogleMapsUrl } from "@hipmi/contracts";
import { AppError } from "../../http/app-error.js";
import { readManualBank, readManualQris } from "../payment-settings/payment-settings.js";
import type { Database } from "../../infrastructure/prisma.js";

export function computeAvailability(input: {
  eventStatus: EventStatusName;
  active: boolean;
  quota: number;
  used: number;
  /** Optional registration window (Event.registrationOpenAt/CloseAt). */
  openAt?: Date | null;
  closeAt?: Date | null;
  now?: Date;
}): CategoryAvailability {
  const remaining = Math.max(0, input.quota - input.used);
  const now = input.now ?? new Date();
  let state: RegistrationState;
  if (input.eventStatus === "DRAFT" || (input.openAt && now < input.openAt)) state = "upcoming";
  else if (input.eventStatus === "CLOSED" || !input.active || (input.closeAt && now >= input.closeAt)) state = "closed";
  else if (remaining === 0) state = "full";
  else state = "open";
  return { state, used: input.used, remaining };
}

export function benefitKey(label: string): string {
  return (
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "benefit"
  );
}

type Benefit = { label: string; quantity: number };
export interface EventExtras {
  benefits: Benefit[];
  tournamentPrize: string;
  /** Flat fee per registration added at checkout (0 = none). */
  adminFeeIdr: number;
  /** Private WhatsApp group per category ("" = not set). */
  whatsappGroups: { TOURNAMENT: string; FUN_MATCH: string };
}

/**
 * Shared benefits and the tournament prize live in `Event.publishedContent` (display order as entered).
 * `CategoryBenefit` rows stay in sync for every category (benefit redemption references them).
 * Older data without the JSON list falls back to the categories' own benefits.
 */
export function readEventExtras(publishedContent: unknown, categories: Array<{ benefits: Benefit[] }> = []): EventExtras {
  const content = publishedContent && typeof publishedContent === "object" ? (publishedContent as Record<string, unknown>) : {};
  const prize = typeof content.tournamentPrize === "string" ? content.tournamentPrize : "";
  let benefits: Benefit[] | null = null;
  if (Array.isArray(content.benefits)) {
    benefits = content.benefits.flatMap((item: unknown) => {
      if (!item || typeof item !== "object") return [];
      const { label, quantity } = item as Record<string, unknown>;
      return typeof label === "string" && typeof quantity === "number" ? [{ label, quantity }] : [];
    });
  }
  if (!benefits) {
    const seen = new Map<string, Benefit>();
    for (const category of categories) for (const benefit of category.benefits) if (!seen.has(benefitKey(benefit.label))) seen.set(benefitKey(benefit.label), benefit);
    benefits = [...seen.values()];
  }
  const fee = content.adminFeeIdr;
  const adminFeeIdr = typeof fee === "number" && Number.isInteger(fee) && fee > 0 ? fee : 0;
  const groups = content.whatsappGroups && typeof content.whatsappGroups === "object" ? (content.whatsappGroups as Record<string, unknown>) : {};
  const group = (key: "TOURNAMENT" | "FUN_MATCH") => (typeof groups[key] === "string" ? groups[key] : "");
  return { benefits, tournamentPrize: prize, adminFeeIdr, whatsappGroups: { TOURNAMENT: group("TOURNAMENT"), FUN_MATCH: group("FUN_MATCH") } };
}

/**
 * Date/time/venue. Start, venue and technical meeting are Event columns; the end time and the
 * "confirmed" flag live in `Event.publishedContent.schedule` (no migration needed).
 */
export function readSchedule(event: {
  eventDate: Date | null;
  venue: string | null;
  technicalMeetingAt: Date | null;
  publishedContent: unknown;
}): EventScheduleView {
  const content = event.publishedContent && typeof event.publishedContent === "object" ? (event.publishedContent as Record<string, unknown>) : {};
  const extra = content.schedule && typeof content.schedule === "object" ? (content.schedule as Record<string, unknown>) : {};
  const endsAt = typeof extra.endsAt === "string" && !Number.isNaN(Date.parse(extra.endsAt)) ? new Date(extra.endsAt).toISOString() : null;
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  const mapsUrl = text(extra.venueMapsUrl);
  return {
    startsAt: event.eventDate?.toISOString() ?? null,
    endsAt: event.eventDate ? endsAt : null,
    venue: event.venue?.trim() || null,
    venueAddress: text(extra.venueAddress),
    venueMapsUrl: mapsUrl && isGoogleMapsUrl(mapsUrl) ? mapsUrl : null,
    technicalMeetingAt: event.technicalMeetingAt?.toISOString() ?? null,
    confirmed: Boolean(event.eventDate) && extra.confirmed === true
  };
}

/** Prisma select for `readSchedule`. */
export const scheduleSelect = { eventDate: true, venue: true, technicalMeetingAt: true, publishedContent: true } as const;

/**
 * Registrations that hold a slot: CONFIRMED, NEEDS_REVIEW and PENDING with an unexpired reservation.
 * Shared by the availability view and the atomic reservation so both count exactly the same way.
 */
/**
 * Registrations that use a slot (OWN-1209-1, owner decision 2026-12-09): paid, under review, or waiting with an
 * uploaded transfer proof. Filling in the form alone does not take a slot; the quota check at proof upload
 * (RegistrationService.uploadProof) keeps the number of transfers under review within the quota.
 */
export function slotHoldingWhere() {
  return {
    OR: [
      { status: { in: ["CONFIRMED" as const, "NEEDS_REVIEW" as const] } },
      { status: "PENDING" as const, paymentAttempts: { some: { status: "PENDING_VERIFICATION" as const } } }
    ]
  };
}

export interface EventSettingsRepository {
  read(now: Date): Promise<AdminEventSettingsView | null>;
  updateCategory(input: CategoryUpdateRequest & { categoryId: string; now: Date }): Promise<{ before: AdminCategoryView; after: AdminCategoryView }>;
  updateEventStatus(input: { status: EventStatusName; expectedUpdatedAt: string; now: Date }): Promise<{ from: EventStatusName; to: EventStatusName }>;
  updateEventExtras(input: EventExtrasUpdateRequest & { now: Date }): Promise<{ before: EventExtras; after: EventExtras }>;
  updateEventSchedule(
    input: EventScheduleUpdateRequest & { now: Date }
  ): Promise<{ before: EventScheduleView & { title: string }; after: EventScheduleView & { title: string } }>;
}

export function toPublicView(view: AdminEventSettingsView | null): PublicEventView {
  if (!view) return { published: false };
  // Draft: no prices/quotas, but the announced schedule (or placeholder) may show.
  if (view.event.status === "DRAFT") return { published: false, schedule: view.event.schedule };
  return {
    published: true,
    event: { slug: view.event.slug, title: view.event.title, status: view.event.status, schedule: view.event.schedule, adminFeeIdr: view.event.adminFeeIdr },
    categories: view.categories.map((category) => ({
      type: category.type,
      title: category.title,
      description: category.description,
      priceIdr: category.priceIdr,
      quota: category.quota,
      teamSize: category.teamSize,
      benefits: category.benefits,
      prize: category.prize,
      state: category.state,
      used: category.used,
      remaining: category.remaining
    }))
  };
}

const conflict = () =>
  new AppError({
    status: 409,
    code: "VERSION_CONFLICT",
    message: "Data sudah diubah oleh admin lain. Muat ulang lalu periksa lagi sebelum menyimpan."
  });

/** Publishing requires every open category to have a real price and quota. */
function assertPublishable(categories: Array<{ title: string; active: boolean; priceIdr: number; quota: number }>) {
  const open = categories.filter((category) => category.active);
  if (open.length === 0) {
    throw new AppError({ status: 409, code: "NOTHING_TO_PUBLISH", message: "Buka pendaftaran minimal satu kategori sebelum mempublikasikan acara." });
  }
  const incomplete = open.filter((category) => category.priceIdr <= 0 || category.quota <= 0).map((category) => category.title);
  if (incomplete.length > 0) {
    throw new AppError({
      status: 409,
      code: "CATEGORY_INCOMPLETE",
      message: `Isi harga dan kuota untuk kategori yang dibuka: ${incomplete.join(", ")}.`
    });
  }
}

type CategoryRow = {
  id: string;
  type: "TOURNAMENT" | "FUN_MATCH";
  title: string;
  description: string | null;
  priceIdr: number;
  memberPriceIdr: number | null;
  quota: number;
  teamSize: number | null;
  active: boolean;
  updatedAt: Date;
  benefits: Array<{ label: string; quantity: number }>;
};

const categorySelect = {
  id: true,
  type: true,
  title: true,
  description: true,
  priceIdr: true,
  memberPriceIdr: true,
  quota: true,
  teamSize: true,
  active: true,
  updatedAt: true,
  benefits: { where: { active: true }, select: { label: true, quantity: true }, orderBy: { benefitKey: "asc" as const } }
} as const;

export class PrismaEventSettingsRepository implements EventSettingsRepository {
  constructor(private readonly db: Database) {}

  private latestEvent(client: Pick<Database, "event"> = this.db) {
    return client.event.findFirst({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        updatedAt: true,
        registrationOpenAt: true,
        registrationCloseAt: true,
        eventDate: true,
        venue: true,
        technicalMeetingAt: true,
        publishedContent: true
      }
    });
  }

  private async usedSlots(client: Pick<Database, "registration">, categoryIds: string[]): Promise<Map<string, number>> {
    const rows = await client.registration.groupBy({
      by: ["categoryId"],
      where: { categoryId: { in: categoryIds }, ...slotHoldingWhere() },
      _count: { _all: true }
    });
    return new Map(rows.map((row) => [row.categoryId, row._count._all]));
  }

  private toView(
    row: CategoryRow,
    event: { status: EventStatusName; registrationOpenAt: Date | null; registrationCloseAt: Date | null },
    used: number,
    now: Date,
    extras: EventExtras
  ): AdminCategoryView {
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      description: row.description ?? "",
      priceIdr: row.priceIdr,
      memberPriceIdr: row.memberPriceIdr,
      quota: row.quota,
      teamSize: row.type === "TOURNAMENT" ? row.teamSize : null,
      active: row.active,
      benefits: extras.benefits,
      prize: row.type === "TOURNAMENT" && extras.tournamentPrize ? extras.tournamentPrize : null,
      updatedAt: row.updatedAt.toISOString(),
      ...computeAvailability({
        eventStatus: event.status,
        active: row.active,
        quota: row.quota,
        used,
        openAt: event.registrationOpenAt,
        closeAt: event.registrationCloseAt,
        now
      })
    };
  }

  async read(now: Date): Promise<AdminEventSettingsView | null> {
    const event = await this.latestEvent();
    if (!event) return null;
    const categories = await this.db.category.findMany({ where: { eventId: event.id }, select: categorySelect, orderBy: { type: "asc" } });
    const used = await this.usedSlots(this.db, categories.map((category) => category.id));
    const extras = readEventExtras(event.publishedContent, categories);
    return {
      event: {
        id: event.id,
        slug: event.slug,
        title: event.title,
        status: event.status,
        updatedAt: event.updatedAt.toISOString(),
        benefits: extras.benefits,
        tournamentPrize: extras.tournamentPrize,
        adminFeeIdr: extras.adminFeeIdr,
        whatsappGroups: extras.whatsappGroups,
        schedule: readSchedule(event)
      },
      categories: categories.map((category) => this.toView(category, event, used.get(category.id) ?? 0, now, extras))
    };
  }

  async updateCategory(input: CategoryUpdateRequest & { categoryId: string; now: Date }) {
    return this.db.$transaction(async (tx) => {
      const event = await this.latestEvent(tx);
      const current = event ? await tx.category.findFirst({ where: { id: input.categoryId, eventId: event.id }, select: categorySelect }) : null;
      if (!event || !current) throw new AppError({ status: 404, code: "CATEGORY_NOT_FOUND", message: "Kategori tidak ditemukan." });
      if (current.updatedAt.toISOString() !== input.expectedUpdatedAt) throw conflict();

      const used = (await this.usedSlots(tx, [current.id])).get(current.id) ?? 0;
      if (input.quota < used) {
        throw new AppError({
          status: 409,
          code: "QUOTA_BELOW_USED",
          message: `Kuota tidak boleh di bawah slot yang sudah terisi (${used}).`,
          fieldErrors: { quota: [`Minimal ${used} (slot sudah terisi).`] }
        });
      }
      if (event.status === "PUBLISHED" && input.active && (input.priceIdr <= 0 || input.quota <= 0)) {
        throw new AppError({
          status: 409,
          code: "CATEGORY_INCOMPLETE",
          message: "Acara sudah dipublikasikan: kategori yang dibuka wajib punya harga dan kuota.",
          fieldErrors: {
            ...(input.priceIdr <= 0 ? { priceIdr: ["Wajib lebih dari 0 saat pendaftaran dibuka."] } : {}),
            ...(input.quota <= 0 ? { quota: ["Wajib lebih dari 0 saat pendaftaran dibuka."] } : {})
          }
        });
      }

      // Conditional update on updatedAt: a concurrent editor's save makes this match zero rows.
      const updated = await tx.category.updateMany({
        where: { id: current.id, updatedAt: current.updatedAt },
        data: {
          title: input.title,
          description: input.description || null,
          priceIdr: input.priceIdr,
          memberPriceIdr: input.memberPriceIdr ?? null,
          quota: input.quota,
          teamSize: current.type === "TOURNAMENT" ? input.teamSize : null,
          active: input.active
        }
      });
      if (updated.count !== 1) throw conflict();

      const after = await tx.category.findUniqueOrThrow({ where: { id: current.id }, select: categorySelect });
      const extras = readEventExtras(event.publishedContent, await tx.category.findMany({ where: { eventId: event.id }, select: { benefits: categorySelect.benefits } }));
      return { before: this.toView(current, event, used, input.now, extras), after: this.toView(after, event, used, input.now, extras) };
    });
  }

  async updateEventStatus(input: { status: EventStatusName; expectedUpdatedAt: string; now: Date }) {
    return this.db.$transaction(async (tx) => {
      const event = await this.latestEvent(tx);
      if (!event) throw new AppError({ status: 404, code: "EVENT_NOT_CONFIGURED", message: "Acara belum dibuat." });
      if (event.updatedAt.toISOString() !== input.expectedUpdatedAt) throw conflict();
      if (event.status === input.status) throw new AppError({ status: 409, code: "STATUS_UNCHANGED", message: "Status acara tidak berubah." });
      if (input.status === "PUBLISHED") {
        assertPublishable(await tx.category.findMany({ where: { eventId: event.id }, select: { title: true, active: true, priceIdr: true, quota: true } }));
        // Manual transfer needs the official account first: never open registration without real payment instructions.
        const payment = await tx.paymentSettings.findUnique({ where: { eventId: event.id }, select: { activeMode: true, manualBankConfig: true } });
        if (!payment || (payment.activeMode === "MANUAL" && !readManualBank(payment.manualBankConfig) && !readManualQris(payment.manualBankConfig))) {
          throw new AppError({
            status: 409,
            code: "PAYMENT_NOT_CONFIGURED",
            message: "Rekening atau QRIS resmi belum diisi developer (menu Metode pembayaran). Acara belum bisa dipublikasikan."
          });
        }
      }
      const updated = await tx.event.updateMany({ where: { id: event.id, updatedAt: event.updatedAt }, data: { status: input.status } });
      if (updated.count !== 1) throw conflict();
      return { from: event.status, to: input.status };
    });
  }

  async updateEventSchedule(input: EventScheduleUpdateRequest & { now: Date }) {
    return this.db.$transaction(async (tx) => {
      const event = await this.latestEvent(tx);
      if (!event) throw new AppError({ status: 404, code: "EVENT_NOT_CONFIGURED", message: "Acara belum dibuat." });
      if (event.updatedAt.toISOString() !== input.expectedUpdatedAt) throw conflict();
      const before = { title: event.title, ...readSchedule(event) };
      const content = event.publishedContent && typeof event.publishedContent === "object" && !Array.isArray(event.publishedContent) ? event.publishedContent : {};
      const startsAt = input.startsAt ? new Date(input.startsAt) : null;
      const data = {
        title: input.title,
        eventDate: startsAt,
        venue: input.venue || null,
        technicalMeetingAt: input.technicalMeetingAt ? new Date(input.technicalMeetingAt) : null,
        publishedContent: {
          ...content,
          schedule: {
            endsAt: startsAt && input.endsAt ? new Date(input.endsAt).toISOString() : null,
            confirmed: Boolean(startsAt) && input.confirmed,
            venueAddress: input.venueAddress || null,
            venueMapsUrl: input.venueMapsUrl || null
          }
        }
      };
      const updated = await tx.event.updateMany({ where: { id: event.id, updatedAt: event.updatedAt }, data });
      if (updated.count !== 1) throw conflict();
      return { before, after: { title: input.title, ...readSchedule(data) } };
    });
  }

  async updateEventExtras(input: EventExtrasUpdateRequest & { now: Date }) {
    return this.db.$transaction(async (tx) => {
      const event = await this.latestEvent(tx);
      if (!event) throw new AppError({ status: 404, code: "EVENT_NOT_CONFIGURED", message: "Acara belum dibuat." });
      if (event.updatedAt.toISOString() !== input.expectedUpdatedAt) throw conflict();
      const categories = await tx.category.findMany({ where: { eventId: event.id }, select: { id: true, benefits: categorySelect.benefits } });
      const before = readEventExtras(event.publishedContent, categories);
      const after: EventExtras = {
        benefits: input.benefits.map((benefit) => ({ label: benefit.label, quantity: benefit.quantity })),
        tournamentPrize: input.tournamentPrize,
        adminFeeIdr: input.adminFeeIdr ?? 0,
        whatsappGroups: input.whatsappGroups ?? { TOURNAMENT: "", FUN_MATCH: "" }
      };

      const content = event.publishedContent && typeof event.publishedContent === "object" && !Array.isArray(event.publishedContent) ? event.publishedContent : {};
      const updated = await tx.event.updateMany({
        where: { id: event.id, updatedAt: event.updatedAt },
        data: { publishedContent: { ...content, benefits: after.benefits, tournamentPrize: after.tournamentPrize, adminFeeIdr: after.adminFeeIdr, whatsappGroups: after.whatsappGroups } }
      });
      if (updated.count !== 1) throw conflict();

      // Same list for every category: upsert by stable key; removed ones are deactivated (redemptions may reference them).
      const keys: string[] = [];
      for (const benefit of after.benefits) {
        let key = benefitKey(benefit.label);
        while (keys.includes(key)) key = `${key}-x`;
        keys.push(key);
      }
      for (const category of categories) {
        for (const [index, benefit] of after.benefits.entries()) {
          const key = keys[index] ?? benefitKey(benefit.label);
          await tx.categoryBenefit.upsert({
            where: { categoryId_benefitKey: { categoryId: category.id, benefitKey: key } },
            create: { categoryId: category.id, benefitKey: key, label: benefit.label, quantity: benefit.quantity },
            update: { label: benefit.label, quantity: benefit.quantity, active: true }
          });
        }
        await tx.categoryBenefit.updateMany({ where: { categoryId: category.id, benefitKey: { notIn: keys } }, data: { active: false } });
      }
      return { before, after };
    });
  }
}
