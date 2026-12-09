import { z } from "zod";

export const paymentModeSchema = z.enum(["MANUAL", "MIDTRANS"]);
export type PaymentMode = z.infer<typeof paymentModeSchema>;

export const categoryTypeSchema = z.enum(["TOURNAMENT", "FUN_MATCH"]);
export type CategoryType = z.infer<typeof categoryTypeSchema>;

export const delegationTypeSchema = z.enum(["HIPMI_PT", "EXTERNAL"]);
export type DelegationType = z.infer<typeof delegationTypeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
    fieldErrors: z.record(z.string(), z.array(z.string())).optional()
  })
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export const healthResponseSchema = z.object({
  data: z.object({ status: z.literal("ok") })
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const adminRoleSchema = z.enum(["ADMIN", "DEVELOPER", "SCANNER"]);
export type AdminRole = z.infer<typeof adminRoleSchema>;

export const adminLoginRequestSchema = z.object({
  email: z.email("Alamat email tidak valid.").max(254),
  password: z.string().min(1, "Password wajib diisi.").max(256)
});
export type AdminLoginRequest = z.infer<typeof adminLoginRequestSchema>;

/** Developer step-up re-authentication (PROJECT_SPEC §7.1). The grant is short-lived and single-use. */
export const STEP_UP_SCOPES = ["payment-mode:change", "payment-bank:change"] as const;
export const stepUpScopeSchema = z.enum(STEP_UP_SCOPES);
export type StepUpScope = z.infer<typeof stepUpScopeSchema>;

export const stepUpRequestSchema = z.object({
  password: z.string().min(1, "Password developer wajib diisi.").max(256),
  /** Which sensitive change the grant authorizes; one grant never covers another scope. */
  scope: stepUpScopeSchema.optional().default("payment-mode:change")
});
export type StepUpRequest = z.infer<typeof stepUpRequestSchema>;

export const stepUpResponseSchema = z.object({
  data: z.object({ grantToken: z.string().min(32), scope: stepUpScopeSchema, expiresAt: z.iso.datetime() })
});
export type StepUpResponse = z.infer<typeof stepUpResponseSchema>;

/** Developer payment mode change (PROJECT_SPEC §7.2). Sent with header `x-step-up-token`. */
export const STEP_UP_TOKEN_HEADER = "x-step-up-token";
export const paymentModeChangeRequestSchema = z.object({
  activeMode: paymentModeSchema,
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().min(10, "Alasan minimal 10 karakter.").max(500, "Alasan maksimal 500 karakter.")
});
export type PaymentModeChangeRequest = z.infer<typeof paymentModeChangeRequestSchema>;

export const adminSessionResponseSchema = z.object({
  data: z.object({
    admin: z.object({ id: z.string(), email: z.string(), role: adminRoleSchema }),
    csrfToken: z.string(),
    expiresAt: z.iso.datetime()
  })
});
export type AdminSessionResponse = z.infer<typeof adminSessionResponseSchema>;

/* ------------------------------- Guest list (F09-T02) ------------------------------- */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Maksimal ${max} karakter.`)
    .optional()
    .transform((value) => (value ? value : undefined));

export const guestCreateRequestSchema = z.object({
  name: z.string().trim().min(2, "Nama tamu minimal 2 karakter.").max(120, "Nama maksimal 120 karakter."),
  /** Optional; the server generates a unique code when empty. Letters, digits and dashes only. */
  invitationRef: z
    .string()
    .trim()
    .toUpperCase()
    .max(32, "Kode undangan maksimal 32 karakter.")
    .regex(/^[A-Z0-9-]*$/, "Kode undangan hanya huruf, angka dan tanda minus.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  delegationInfo: optionalText(160),
  notes: optionalText(300),
  /** Optional: the QR invitation is emailed here automatically (OWN-1207-11). */
  email: z
    .union([z.literal(""), z.email("Alamat email tidak valid.").max(254)])
    .optional()
    .transform((value) => (value ? value.trim().toLowerCase() : undefined))
});
export type GuestCreateRequest = z.input<typeof guestCreateRequestSchema>;

/** (Re)send the QR invitation; a new email address also issues a new QR (the old one stops working). */
export const guestInviteRequestSchema = z.object({
  email: z
    .union([z.literal(""), z.email("Alamat email tidak valid.").max(254)])
    .optional()
    .transform((value) => (value ? value.trim().toLowerCase() : undefined))
});
export type GuestInviteRequest = z.input<typeof guestInviteRequestSchema>;

export const guestCheckInRequestSchema = z.object({
  identityNote: z.string().trim().min(3, "Tulis cara identitas diverifikasi (mis. KTP dicocokkan).").max(300, "Maksimal 300 karakter.")
});
export type GuestCheckInRequest = z.infer<typeof guestCheckInRequestSchema>;

export const GUEST_STATUS_FILTERS = ["all", "pending", "checked-in"] as const;
export const guestListQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  status: z.enum(GUEST_STATUS_FILTERS).optional().default("all"),
  offset: z.coerce.number().int().min(0).max(100_000).optional().default(0),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50)
});
export type GuestListQuery = z.infer<typeof guestListQuerySchema>;

export interface GuestView {
  id: string;
  invitationRef: string;
  name: string;
  delegationInfo: string | null;
  notes: string | null;
  email: string | null;
  /** Latest invitation email (null when none was queued). */
  invite: { status: "QUEUED" | "PROCESSING" | "SENT" | "FAILED" | "CANCELLED"; at: string; lastError: string | null; previewOnly: boolean } | null;
  checkIn: { at: string; by: string; identityNote: string } | null;
}

export interface GuestListView {
  event: { slug: string; title: string };
  items: GuestView[];
  /** Matching the current query/filter. */
  matched: number;
  totals: { all: number; checkedIn: number };
}

/* ------------------------- Event & category settings (F08-T03 / F05-T01) ------------------------- */

export const eventStatusSchema = z.enum(["DRAFT", "PUBLISHED", "CLOSED"]);
export type EventStatusName = z.infer<typeof eventStatusSchema>;

/** Registration availability computed by the server (never by the browser). */
export const REGISTRATION_STATES = ["open", "full", "closed", "upcoming"] as const;
export type RegistrationState = (typeof REGISTRATION_STATES)[number];

export const MAX_PRICE_IDR = 100_000_000;
export const MAX_QUOTA = 10_000;

export const categoryBenefitInputSchema = z.object({
  label: z.string().trim().min(2, "Benefit minimal 2 karakter.").max(80, "Benefit maksimal 80 karakter."),
  quantity: z.number().int().min(1, "Jumlah minimal 1.").max(100, "Jumlah maksimal 100.")
});

export const categoryUpdateRequestSchema = z.object({
  title: z.string().trim().min(3, "Judul minimal 3 karakter.").max(60, "Judul maksimal 60 karakter."),
  description: z.string().trim().max(280, "Deskripsi maksimal 280 karakter."),
  priceIdr: z.number().int("Harga harus bilangan bulat rupiah.").min(0, "Harga tidak boleh negatif.").max(MAX_PRICE_IDR, "Harga terlalu besar."),
  /** Price for HIPMI PT UNJ members; null = same as priceIdr. Private: never in the public view. */
  memberPriceIdr: z.number().int("Harga harus bilangan bulat rupiah.").min(1, "Harga anggota minimal Rp1 (kosongkan bila sama).").max(MAX_PRICE_IDR, "Harga terlalu besar.").nullable().default(null),
  quota: z.number().int("Kuota harus bilangan bulat.").min(0, "Kuota tidak boleh negatif.").max(MAX_QUOTA, "Kuota terlalu besar."),
  /** Players per team; tournament only (ignored for fun match). */
  teamSize: z.number().int().min(2, "Minimal 2 pemain per tim.").max(10, "Maksimal 10 pemain per tim.").nullable(),
  /** Manual switch: admins close registration even when slots remain. */
  active: z.boolean(),
  /** Optimistic concurrency: the `updatedAt` the editor loaded. */
  expectedUpdatedAt: z.iso.datetime()
});
export type CategoryUpdateRequest = z.input<typeof categoryUpdateRequestSchema>;

/**
 * Event-wide extras (OWN-1207-2): one benefit list shared by every category, and a prize pool
 * that only applies to the Mini Tournament. Optimistic concurrency on the event's `updatedAt`.
 */
/** WhatsApp group invite link (https://chat.whatsapp.com/…); empty string = not set. */
export const whatsappGroupUrlSchema = z
  .string()
  .trim()
  .max(200, "Link terlalu panjang.")
  .refine((value) => value === "" || /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}\/?(\?.*)?$/.test(value), "Gunakan link undangan grup, contoh https://chat.whatsapp.com/AbCdEf…");

export const eventExtrasUpdateRequestSchema = z.object({
  benefits: z.array(categoryBenefitInputSchema).max(10, "Maksimal 10 benefit."),
  tournamentPrize: z.string().trim().max(120, "Prizepool maksimal 120 karakter."),
  /** Flat admin/service fee per registration, added to the ticket price at checkout (0 = none). */
  adminFeeIdr: z.number().int("Biaya admin harus bilangan bulat rupiah.").min(0, "Biaya admin tidak boleh negatif.").max(1_000_000, "Biaya admin terlalu besar.").default(0),
  /** WhatsApp group per category, shown only to participants whose payment is verified. */
  whatsappGroups: z.object({ TOURNAMENT: whatsappGroupUrlSchema, FUN_MATCH: whatsappGroupUrlSchema }).default({ TOURNAMENT: "", FUN_MATCH: "" }),
  expectedUpdatedAt: z.iso.datetime()
});
export type EventExtrasUpdateRequest = z.input<typeof eventExtrasUpdateRequestSchema>;

/**
 * Event date/time/venue. While `confirmed` is false the date is a placeholder announced as
 * "subject to change"; null values are shown as TBA.
 */
export interface EventScheduleView {
  startsAt: string | null;
  endsAt: string | null;
  venue: string | null;
  /** Full street address of the venue; null = not announced. */
  venueAddress: string | null;
  /** Google Maps link (https, Google Maps host only); the venue name links here when set. */
  venueMapsUrl: string | null;
  technicalMeetingAt: string | null;
  confirmed: boolean;
}

const MAPS_HOSTS = ["maps.app.goo.gl", "goo.gl", "maps.google.com", "www.google.com", "google.com", "www.google.co.id", "google.co.id"];
/** True for https Google Maps links (share links `maps.app.goo.gl/...` or `google.com/maps/...`). */
export function isGoogleMapsUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || !MAPS_HOSTS.includes(url.hostname)) return false;
  if (url.hostname === "maps.app.goo.gl" || url.hostname === "maps.google.com") return true;
  if (url.hostname === "goo.gl") return url.pathname.startsWith("/maps");
  return url.pathname.startsWith("/maps");
}

const offsetDateTime = z.iso.datetime({ offset: true, message: "Format tanggal/jam tidak valid." });
export const eventScheduleUpdateRequestSchema = z
  .object({
    /** Event name shown on tickets, emails and registration pages. */
    title: z.string().trim().min(3, "Nama acara minimal 3 karakter.").max(80, "Nama acara maksimal 80 karakter."),
    startsAt: offsetDateTime.nullable(),
    endsAt: offsetDateTime.nullable(),
    venue: z.string().trim().max(120, "Venue maksimal 120 karakter."),
    venueAddress: z.string().trim().max(300, "Alamat maksimal 300 karakter.").default(""),
    venueMapsUrl: z
      .string()
      .trim()
      .max(500, "Link maksimal 500 karakter.")
      .refine((value) => value === "" || isGoogleMapsUrl(value), "Gunakan link Google Maps (https://maps.app.goo.gl/... atau https://www.google.com/maps/...).")
      .default(""),
    technicalMeetingAt: offsetDateTime.nullable(),
    confirmed: z.boolean(),
    expectedUpdatedAt: z.iso.datetime()
  })
  .superRefine((value, ctx) => {
    if (value.endsAt && !value.startsAt) ctx.addIssue({ code: "custom", path: ["startsAt"], message: "Isi tanggal & jam mulai terlebih dahulu." });
    if (value.endsAt && value.startsAt && Date.parse(value.endsAt) <= Date.parse(value.startsAt)) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "Jam selesai harus setelah jam mulai." });
    }
    if (value.confirmed && !value.startsAt) ctx.addIssue({ code: "custom", path: ["confirmed"], message: "Jadwal final wajib punya tanggal & jam mulai." });
  });
export type EventScheduleUpdateRequest = z.input<typeof eventScheduleUpdateRequestSchema>;

export const eventStatusUpdateRequestSchema = z.object({
  status: eventStatusSchema,
  expectedUpdatedAt: z.iso.datetime()
});
export type EventStatusUpdateRequest = z.infer<typeof eventStatusUpdateRequestSchema>;

export interface CategoryAvailability {
  state: RegistrationState;
  /** Slots held by confirmed, under-review and unexpired pending registrations. */
  used: number;
  remaining: number;
}

export interface AdminCategoryView extends CategoryAvailability {
  id: string;
  type: "TOURNAMENT" | "FUN_MATCH";
  title: string;
  description: string;
  /** Public price (external / general participants). */
  priceIdr: number;
  /** HIPMI PT UNJ member price; null = same as priceIdr. Admin-only. */
  memberPriceIdr: number | null;
  quota: number;
  teamSize: number | null;
  active: boolean;
  /** The event-wide benefit list (identical for every category). */
  benefits: Array<{ label: string; quantity: number }>;
  /** Prize pool text; only the tournament has one. */
  prize: string | null;
  updatedAt: string;
}

export interface AdminEventSettingsView {
  event: {
    id: string;
    slug: string;
    title: string;
    status: EventStatusName;
    updatedAt: string;
    benefits: Array<{ label: string; quantity: number }>;
    /** Empty string = not announced yet. */
    tournamentPrize: string;
    /** Flat fee per registration added at checkout (0 = none). */
    adminFeeIdr: number;
    /** Private: never in the public view. Empty string = not set. */
    whatsappGroups: { TOURNAMENT: string; FUN_MATCH: string };
    schedule: EventScheduleView;
  };
  categories: AdminCategoryView[];
}

/** Public landing data. Unpublished (DRAFT) events expose no prices or quotas. */
export type PublicEventView =
  | { published: false; schedule?: EventScheduleView }
  | {
      published: true;
      event: { slug: string; title: string; status: Exclude<EventStatusName, "DRAFT">; schedule: EventScheduleView; adminFeeIdr: number };
      categories: Array<
        CategoryAvailability & {
          type: "TOURNAMENT" | "FUN_MATCH";
          title: string;
          description: string;
          priceIdr: number;
          quota: number;
          teamSize: number | null;
          benefits: Array<{ label: string; quantity: number }>;
          prize: string | null;
        }
      >;
    };

/* ------------------------------- Registration (F05-T02/T03/T04) ------------------------------- */

const personName = (label: string) =>
  z.string().trim().min(2, `${label} minimal 2 karakter.`).max(100, `${label} maksimal 100 karakter.`);

/**
 * Indonesian WhatsApp number: accepts 08…, +628… or 628… with spaces/dashes/dots and normalizes to
 * 628xxxxxxxx (10–15 digits in total).
 */
export function normalizeWhatsapp(value: string): string | null {
  const digits = value.replace(/[\s.()-]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  const normalized = digits.startsWith("62") ? digits : digits.startsWith("0") ? `62${digits.slice(1)}` : digits.startsWith("8") ? `62${digits}` : null;
  if (!normalized || !/^628\d{7,12}$/.test(normalized)) return null;
  return normalized;
}

export const whatsappSchema = z
  .string("Isi nomor WhatsApp aktif.")
  .trim()
  .min(1, "Isi nomor WhatsApp aktif.")
  .max(25, "Nomor WhatsApp terlalu panjang.")
  .transform((value, context) => {
    const normalized = normalizeWhatsapp(value);
    if (!normalized) {
      context.addIssue({ code: "custom", message: "Nomor WhatsApp tidak valid. Contoh: 0812 3456 7890." });
      return z.NEVER;
    }
    return normalized;
  });

/** Displays 628123456789 as +62 812-3456-789. */
export function formatWhatsapp(normalized: string): string {
  const rest = normalized.slice(2);
  return `+62 ${rest.slice(0, 3)}-${rest.slice(3, 7)}-${rest.slice(7)}`;
}

/** Instagram accounts every participant must follow (screenshot proof before the payment proof). */
export const FOLLOW_ACCOUNTS = [
  { key: "HIPMI_PT_UNJ", label: "HIPMI PT UNJ", handle: "@hipmi_unj", url: "https://www.instagram.com/hipmi_unj/" },
  { key: "SKITRAW", label: "SKITRAW Youth Department", handle: "@skitrawyouthdepartement", url: "https://www.instagram.com/skitrawyouthdepartement/" }
] as const;
export type FollowAccountKey = (typeof FOLLOW_ACCOUNTS)[number]["key"];
export const followAccountSchema = z.enum(["HIPMI_PT_UNJ", "SKITRAW"]);
/** Follow screenshots: images only (validated by magic bytes on the server). */
export const FOLLOW_PROOF_MIME_TYPES = ["image/png", "image/jpeg"] as const;

const registrationCommon = {
  whatsapp: whatsappSchema,
  email: z.email("Alamat email tidak valid.").max(254).transform((value) => value.trim().toLowerCase()),
  delegationType: delegationTypeSchema,
  institution: z.string().trim().min(2, "Isi asal kampus/instansi (atau tulis Umum).").max(120, "Maksimal 120 karakter."),
  /** Participant confirms the category rules and consents to data processing for this event. */
  consent: z.literal(true, "Setujui ketentuan kategori dan penggunaan data untuk melanjutkan."),
  /** Generated once per form in the browser; a double submit returns the same registration. */
  idempotencyKey: z.uuid()
};

export const registrationCreateRequestSchema = z.discriminatedUnion("categoryType", [
  z.object({
    categoryType: z.literal("TOURNAMENT"),
    teamName: z.string().trim().min(2, "Nama tim minimal 2 karakter.").max(60, "Nama tim maksimal 60 karakter."),
    contactName: personName("Nama perwakilan"),
    members: z.array(personName("Nama pemain")).min(1).max(10),
    ...registrationCommon
  }),
  z.object({
    categoryType: z.literal("FUN_MATCH"),
    contactName: personName("Nama peserta"),
    ...registrationCommon
  })
]);
export type RegistrationCreateRequest = z.input<typeof registrationCreateRequestSchema>;

export interface RegistrationCreatedView {
  publicRef: string;
  /** Private status/ticket access secret. Shown once; only its hash is stored. */
  accessToken: string;
  status: string;
  category: { type: "TOURNAMENT" | "FUN_MATCH"; title: string };
  /** Total to pay = ticketPriceIdr + adminFeeIdr (server snapshot). */
  amountIdr: number;
  ticketPriceIdr: number;
  adminFeeIdr: number;
  paymentMode: "MANUAL" | "MIDTRANS";
  reservationExpiresAt: string | null;
}

export const registrationAccessRequestSchema = z.object({ token: z.string().trim().min(32).max(128) });

export interface RegistrationStatusView {
  publicRef: string;
  /** Server-derived: a PENDING registration past its reservation shows as EXPIRED. */
  status: "PENDING" | "CONFIRMED" | "EXPIRED" | "CANCELLED" | "NEEDS_REVIEW";
  event: { title: string; schedule: EventScheduleView };
  category: { type: "TOURNAMENT" | "FUN_MATCH"; title: string };
  teamName: string | null;
  contactName: string;
  members: string[];
  email: string;
  delegationType: "HIPMI_PT" | "EXTERNAL";
  institution: string | null;
  /** Total to pay = ticketPriceIdr + adminFeeIdr (server snapshot). */
  amountIdr: number;
  ticketPriceIdr: number;
  adminFeeIdr: number;
  paymentMode: "MANUAL" | "MIDTRANS";
  payment: { status: string; expiresAt: string | null } | null;
  reservationExpiresAt: string | null;
  createdAt: string;
  /** Official transfer details while a manual payment is still expected; null when not configured (never invented). */
  paymentInstructions: ManualBankView | null;
  /** Organizer's static QRIS while a manual payment is expected; the image is served by GET /registrations/me/qris. */
  qris: { merchantName: string; version: string } | null;
  /** Latest uploaded proof, if any. */
  latestProof: { version: number; status: ProofStatusName; uploadedAt: string; originalName: string; rejectionReason: string | null } | null;
  /** True when the participant may upload (another) transfer proof now (requires both follow screenshots and a free slot). */
  canUploadProof: boolean;
  /**
   * Slots of this category while a payment is still expected (null otherwise). A slot is only taken once a transfer
   * proof is uploaded, so `full` warns the participant not to transfer.
   */
  slots: { left: number; full: boolean } | null;
  /** Normalized 628… number; null for registrations created before it was required. */
  whatsapp: string | null;
  /** Upload time of each required Instagram follow screenshot (null = missing). */
  followProofs: Record<FollowAccountKey, string | null>;
  /** True while follow screenshots may be (re)uploaded (registration still awaiting payment). */
  canUploadFollowProof: boolean;
  /** Category WhatsApp group, only once the payment is verified (null otherwise or when not set). */
  whatsappGroupUrl: string | null;
  /** Attendance ticket once the payment is verified (QR via GET /registrations/me/ticket). */
  ticket: { status: "ISSUED" | "REVOKED"; issuedAt: string } | null;
}

/* ------------------------------- Manual payment (F06) ------------------------------- */

export const manualBankConfigSchema = z.object({
  bankName: z.string().trim().min(2, "Nama bank minimal 2 karakter.").max(60, "Maksimal 60 karakter."),
  accountNumber: z
    .string()
    .trim()
    .regex(/^[0-9][0-9 -]{4,28}[0-9]$/, "Nomor rekening hanya angka (boleh spasi/tanda minus), 6–30 karakter."),
  accountHolder: z.string().trim().min(2, "Nama pemilik rekening minimal 2 karakter.").max(100, "Maksimal 100 karakter."),
  notes: z.string().trim().max(300, "Maksimal 300 karakter.").optional().default("")
});
export type ManualBankConfig = z.infer<typeof manualBankConfigSchema>;
export interface ManualBankView {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  notes: string;
}

export const manualBankUpdateRequestSchema = manualBankConfigSchema.extend({ expectedVersion: z.number().int().min(1) });
export type ManualBankUpdateRequest = z.input<typeof manualBankUpdateRequestSchema>;

export type ProofStatusName = "PENDING" | "APPROVED" | "REJECTED" | "SUPERSEDED";

/** Accepted proof formats (validated by magic bytes on the server, not by the browser's MIME type). */
export const PROOF_MIME_TYPES = ["image/png", "image/jpeg", "application/pdf"] as const;
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;
export const PROOF_FILENAME_HEADER = "x-file-name";

export const PAYMENT_QUEUE_FILTERS = ["PENDING_VERIFICATION", "PAID", "REJECTED", "all"] as const;
export const paymentQueueQuerySchema = z.object({
  status: z.enum(PAYMENT_QUEUE_FILTERS).optional().default("PENDING_VERIFICATION"),
  q: z.string().trim().max(120).optional().default(""),
  offset: z.coerce.number().int().min(0).max(100_000).optional().default(0),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50)
});
export type PaymentQueueQuery = z.infer<typeof paymentQueueQuerySchema>;

export interface PaymentQueueItem {
  attemptId: string;
  status: string;
  amountIdr: number;
  provider: "MANUAL" | "MIDTRANS";
  updatedAt: string;
  confirmedAt: string | null;
  reviewReason: string | null;
  reviewedBy: string | null;
  registration: {
    publicRef: string;
    status: string;
    categoryTitle: string;
    categoryType: "TOURNAMENT" | "FUN_MATCH";
    teamName: string | null;
    contactName: string;
    members: string[];
    email: string;
    delegationType: "HIPMI_PT" | "EXTERNAL";
    institution: string | null;
    whatsapp: string | null;
    createdAt: string;
  };
  /** Instagram follow screenshots (file via GET /admin/payments/follow-proofs/:id/file). */
  followProofs: Array<{ id: string; account: FollowAccountKey; uploadedAt: string }>;
  proofs: Array<{
    id: string;
    version: number;
    status: ProofStatusName;
    mimeType: string;
    sizeBytes: number;
    originalName: string;
    uploadedAt: string;
    rejectionReason: string | null;
    verifiedBankReference: string | null;
  }>;
}

export interface PaymentQueueView {
  items: PaymentQueueItem[];
  matched: number;
  counts: { PENDING_VERIFICATION: number; PAID: number; REJECTED: number };
}

export const paymentApproveRequestSchema = z.object({
  proofId: z.uuid(),
  /** Bank statement reference used to reconcile (unique: one bank transfer confirms one payment). */
  bankReference: z.string().trim().max(80, "Maksimal 80 karakter.").optional().default("")
});
export type PaymentApproveRequest = z.input<typeof paymentApproveRequestSchema>;

export const paymentRejectRequestSchema = z.object({
  proofId: z.uuid(),
  reason: z.string().trim().min(5, "Tulis alasan penolakan (minimal 5 karakter).").max(300, "Maksimal 300 karakter.")
});
export type PaymentRejectRequest = z.infer<typeof paymentRejectRequestSchema>;

/** Undo a mistaken approval: the payment returns to REJECTED with a reason the participant sees. */
export const paymentRevokeRequestSchema = z.object({
  reason: z.string().trim().min(5, "Tulis alasan pembatalan (minimal 5 karakter).").max(300, "Maksimal 300 karakter.")
});
export type PaymentRevokeRequest = z.infer<typeof paymentRevokeRequestSchema>;

/** Admin cancels a registration (slot freed, ticket revoked, data kept for reports). */
export const participantCancelRequestSchema = z.object({
  reason: z.string().trim().min(5, "Tulis alasan pembatalan (minimal 5 karakter).").max(300, "Maksimal 300 karakter.")
});
export type ParticipantCancelRequest = z.infer<typeof participantCancelRequestSchema>;

/** Permanent removal, only for registrations that never paid, got a ticket, checked in or took a benefit. */
export const participantDeleteRequestSchema = z.object({
  reason: z.string().trim().min(5, "Tulis alasan penghapusan (minimal 5 karakter).").max(300, "Maksimal 300 karakter.")
});
export type ParticipantDeleteRequest = z.infer<typeof participantDeleteRequestSchema>;

/** Organizer's static QRIS (manual payment channel next to bank transfer). */
export interface ManualQrisView {
  merchantName: string;
  /** Changes whenever the image changes (cache-busting for previews). */
  updatedAt: string;
}
export const QRIS_MIME_TYPES = ["image/png", "image/jpeg"] as const;
export const QRIS_MAX_BYTES = 2 * 1024 * 1024;
export const QRIS_MERCHANT_HEADER = "x-qris-merchant";
export const EXPECTED_VERSION_HEADER = "x-expected-version";
export const qrisMerchantSchema = z.string().trim().min(2, "Nama merchant minimal 2 karakter.").max(80, "Maksimal 80 karakter.");

/* ------------------------------- Tickets & access by registration number ------------------------------- */

/** Ticket QR content: opaque token only (no personal data). Shown only for a verified payment. */
export interface RegistrationTicketView {
  payload: string;
  publicRef: string;
  issuedAt: string;
  holder: string;
  members: string[];
  category: { type: "TOURNAMENT" | "FUN_MATCH"; title: string };
  event: { title: string; schedule: EventScheduleView };
}

/**
 * "Tiket saya" without copying a link: registration number + the registrant's email.
 * The number alone is not enough (it is printed and shared); see PROJECT_SPEC §4 private access.
 */
export const registrationLookupRequestSchema = z.object({
  publicRef: z
    .string()
    .trim()
    .toUpperCase()
    .transform((value) => (value.startsWith("REG-") ? value : `REG-${value}`))
    .pipe(z.string().regex(/^REG-[A-Z0-9]{8}$/, "Nomor pendaftaran berformat REG-XXXXXXXX.")),
  email: z.email("Alamat email tidak valid.").max(254).transform((value) => value.trim().toLowerCase())
});
export type RegistrationLookupRequest = z.input<typeof registrationLookupRequestSchema>;

/* ------------------------------- Scanner check-in (F09-T01) ------------------------------- */

/**
 * The door scans a QR (`HPT1.` participant ticket, `HPG1.` guest invitation) or types a code
 * (registration number `REG-XXXXXXXX` / guest invitation code). A typed code is a manual lookup:
 * the committee must verify identity and write how (a missing QR is not an exemption).
 */
export const checkInScanRequestSchema = z.object({
  code: z.string().trim().min(3, "Masukkan kode QR atau nomor pendaftaran.").max(200, "Kode terlalu panjang.")
});
export type CheckInScanRequest = z.infer<typeof checkInScanRequestSchema>;

export const checkInConfirmRequestSchema = checkInScanRequestSchema.extend({
  identityNote: z
    .string()
    .trim()
    .max(300, "Maksimal 300 karakter.")
    .optional()
    .transform((value) => (value ? value : undefined))
});
export type CheckInConfirmRequest = z.input<typeof checkInConfirmRequestSchema>;

/**
 * Undo a wrong check-in (OWN-1209-3). ADMIN/DEVELOPER may undo any check-in; SCANNER only its own,
 * within this many minutes. Never allowed once a benefit was taken.
 */
export const SCANNER_UNDO_WINDOW_MINUTES = 5;

export const checkInUndoRequestSchema = checkInScanRequestSchema.extend({
  reason: z.string().trim().min(3, "Tulis alasan pembatalan (minimal 3 karakter).").max(300, "Maksimal 300 karakter.")
});
export type CheckInUndoRequest = z.infer<typeof checkInUndoRequestSchema>;

/** READY = may check in now. Every other verdict blocks check-in. */
export const CHECK_IN_VERDICTS = ["READY", "ALREADY_CHECKED_IN", "NOT_PAID", "TICKET_REVOKED", "NOT_FOUND"] as const;
export type CheckInVerdict = (typeof CHECK_IN_VERDICTS)[number];

export interface CheckInSubjectView {
  kind: "participant" | "guest";
  /** Registration number or guest invitation code. */
  ref: string;
  /** Team name (tournament), participant name (fun match) or guest name. */
  name: string;
  contactName: string | null;
  category: { type: "TOURNAMENT" | "FUN_MATCH"; title: string } | null;
  members: string[];
  /** Institution / delegation text shown to help identify the person. */
  delegation: string | null;
}

export interface CheckInScanView {
  verdict: CheckInVerdict;
  /** `qr` when the code came from a scanned QR, `manual` for a typed registration/invitation code. */
  method: "qr" | "manual";
  /** True when confirming needs an identity note (guests always; participants on a manual lookup). */
  requiresIdentityNote: boolean;
  subject: CheckInSubjectView | null;
  checkIn: { at: string; by: string; identityNote: string | null } | null;
}

/* ------------------------------- Participants (F08-T02) ------------------------------- */

export const PARTICIPANT_STATUS_FILTERS = ["all", "awaiting-payment", "awaiting-review", "confirmed", "checked-in", "expired", "cancelled"] as const;
export type ParticipantStatusFilter = (typeof PARTICIPANT_STATUS_FILTERS)[number];

export const participantListQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  status: z.enum(PARTICIPANT_STATUS_FILTERS).optional().default("all"),
  category: z.enum(["all", "TOURNAMENT", "FUN_MATCH"]).optional().default("all"),
  offset: z.coerce.number().int().min(0).max(100_000).optional().default(0),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25)
});
export type ParticipantListQuery = z.infer<typeof participantListQuerySchema>;

/** Display state derived on the server (a PENDING registration past its hold is EXPIRED). */
export type ParticipantStage = "AWAITING_PAYMENT" | "AWAITING_REVIEW" | "CONFIRMED" | "CHECKED_IN" | "EXPIRED" | "CANCELLED";

export interface ParticipantListItem {
  id: string;
  publicRef: string;
  stage: ParticipantStage;
  category: { type: "TOURNAMENT" | "FUN_MATCH"; title: string };
  teamName: string | null;
  contactName: string;
  email: string;
  delegationType: "HIPMI_PT" | "EXTERNAL";
  institution: string | null;
  members: string[];
  whatsapp: string | null;
  amountIdr: number;
  paymentMode: "MANUAL" | "MIDTRANS";
  createdAt: string;
  reservationExpiresAt: string | null;
  confirmedAt: string | null;
}

export interface ParticipantListView {
  items: ParticipantListItem[];
  matched: number;
  stats: {
    total: number;
    awaitingPayment: number;
    awaitingReview: number;
    confirmed: number;
    checkedIn: number;
    /** Confirmed + slots currently held, against the category quota. */
    categories: Array<{ type: "TOURNAMENT" | "FUN_MATCH"; title: string; quota: number; confirmed: number; held: number }>;
  };
}

export interface ParticipantDetailView extends ParticipantListItem {
  followProofs: Array<{ id: string; account: FollowAccountKey; uploadedAt: string }>;
  payments: Array<{
    id: string;
    provider: "MANUAL" | "MIDTRANS";
    status: string;
    amountIdr: number;
    createdAt: string;
    confirmedAt: string | null;
    reviewReason: string | null;
    reviewedBy: string | null;
    proofs: Array<{ id: string; version: number; status: ProofStatusName; originalName: string; uploadedAt: string; rejectionReason: string | null }>;
  }>;
  ticket: { status: "ISSUED" | "REVOKED"; issuedAt: string; revokedAt: string | null; revokeReason: string | null } | null;
  checkIn: { at: string; by: string } | null;
  /** Participant emails, newest first (status of the durable outbox). */
  emails: Array<{ kind: string; status: "QUEUED" | "PROCESSING" | "SENT" | "FAILED" | "CANCELLED"; at: string; previewOnly: boolean; lastError: string | null }>;
  /** Who cancelled the registration and why (from the audit log); null when not cancelled. */
  cancellation: { at: string | null; by: string | null; reason: string | null } | null;
  /** Server-decided admin actions, so the panel never offers what the API would refuse. */
  actions: {
    canCancel: boolean;
    cancelBlockedReason: string | null;
    canDelete: boolean;
    deleteBlockedReason: string | null;
    /** Undo a wrong check-in (OWN-1209-3); false when not checked in or a benefit was already taken. */
    canUndoCheckIn: boolean;
    undoCheckInBlockedReason: string | null;
  };
}

/* ------------------------------- Admin tickets (F08-T02 tickets) ------------------------------- */

export const TICKET_FILTERS = ["all", "undelivered", "checked-in", "revoked"] as const;
export type TicketFilter = (typeof TICKET_FILTERS)[number];

export const ticketListQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  status: z.enum(TICKET_FILTERS).optional().default("all"),
  offset: z.coerce.number().int().min(0).max(100_000).optional().default(0),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25)
});
export type TicketListQuery = z.infer<typeof ticketListQuerySchema>;

/**
 * Latest ticket email: SENT = really delivered to the mail server, PREVIEW = development preview only
 * (address outside the allowlist), QUEUED = waiting/sending, FAILED = gave up after retries,
 * CANCELLED = skipped (e.g. replaced), NONE = never queued.
 */
export type TicketDeliveryState = "SENT" | "PREVIEW" | "QUEUED" | "FAILED" | "CANCELLED" | "NONE";

export interface TicketListItem {
  registrationId: string;
  publicRef: string;
  /** Team name (tournament) or participant name. */
  name: string;
  contactName: string;
  email: string;
  category: { type: "TOURNAMENT" | "FUN_MATCH"; title: string };
  ticket: { status: "ISSUED" | "REVOKED"; issuedAt: string; revokedAt: string | null; revokeReason: string | null };
  delivery: { state: TicketDeliveryState; at: string | null; attempts: number; lastError: string | null };
  checkIn: { at: string; by: string } | null;
}

export interface TicketListView {
  items: TicketListItem[];
  matched: number;
  /** `undelivered`/`failed` count only active tickets of people not checked in yet. */
  stats: { issued: number; delivered: number; undelivered: number; failed: number; checkedIn: number; revoked: number };
  /** From event settings; null while not decided. Used for the "QR not yet delivered" warning. */
  technicalMeetingAt: string | null;
}

/** Replace a leaked/lost QR: the old QR stops working immediately and a new ticket email is queued. */
export const ticketReissueRequestSchema = z.object({
  reason: z.string().trim().min(5, "Tulis alasan terbit ulang (minimal 5 karakter).").max(300, "Maksimal 300 karakter.")
});
export type TicketReissueRequest = z.infer<typeof ticketReissueRequestSchema>;

/* ------------------------------- Admin dashboard (F08-T01) ------------------------------- */

/**
 * `/admin` overview. Door-only SCANNER sessions get `scope: "door"` and `full: null`
 * (attendance only: no money, no participant data).
 */
export interface AdminDashboardView {
  scope: "full" | "door";
  event: { title: string; status: EventStatusName; eventDate: string | null; venue: string | null; technicalMeetingAt: string | null };
  attendance: { participants: { checkedIn: number; expected: number }; guests: { checkedIn: number; total: number } };
  full: {
    paymentMode: "MANUAL" | "MIDTRANS";
    categories: Array<{
      type: "TOURNAMENT" | "FUN_MATCH";
      title: string;
      active: boolean;
      state: RegistrationState;
      priceIdr: number;
      quota: number;
      confirmed: number;
      /** Slots held by unpaid/under-review registrations. */
      held: number;
      remaining: number;
    }>;
    /** Only verified (PAID) payments count as revenue. */
    revenue: { verifiedIdr: number; pendingIdr: number; pendingCount: number; oldestPendingAt: string | null };
    registrations: { total: number; awaitingPayment: number; awaitingReview: number; confirmed: number };
    tickets: { issued: number; delivered: number; undelivered: number; failed: number };
    /** Emails (any kind) that gave up after retries. */
    failedEmails: number;
    recent: ParticipantListItem[];
  } | null;
}

/* ------------------------------- Laporan (OWN-1208-2) ------------------------------- */

/** CSV exports; the printable pages use AdminReportView. */
export const REPORT_CSV_KINDS = ["participants", "finance", "benefits", "guests"] as const;
export type ReportCsvKind = (typeof REPORT_CSV_KINDS)[number];

export interface ReportParticipantRow {
  publicRef: string;
  category: { type: "TOURNAMENT" | "FUN_MATCH"; title: string };
  /** Team name (tournament) or participant name. */
  name: string;
  contactName: string;
  members: string[];
  email: string;
  whatsapp: string | null;
  delegationType: DelegationType;
  institution: string | null;
  stage: ParticipantStage;
  registeredAt: string;
  paymentMode: "MANUAL" | "MIDTRANS";
  /** Latest payment attempt status (null = none). */
  paymentStatus: string | null;
  amountIdr: number;
  ticketPriceIdr: number;
  adminFeeIdr: number;
  verifiedAt: string | null;
  verifiedBy: string | null;
  bankReference: string | null;
  checkInAt: string | null;
  checkInBy: string | null;
  /** Paid, then cancelled by the organizer: the refund is handled manually. */
  refundToHandle: boolean;
}

export interface ReportCategorySummary {
  type: "TOURNAMENT" | "FUN_MATCH";
  title: string;
  quota: number;
  priceIdr: number;
  registered: number;
  awaitingPayment: number;
  awaitingReview: number;
  confirmed: number;
  checkedIn: number;
  expired: number;
  cancelled: number;
}

export interface ReportFinance {
  /** Every verified (PAID) payment, including ones cancelled later (money was received). */
  verifiedIdr: number;
  verifiedCount: number;
  ticketIdr: number;
  adminFeeIdr: number;
  byCategory: Array<{ type: "TOURNAMENT" | "FUN_MATCH"; title: string; count: number; amountIdr: number }>;
  byDelegation: Array<{ delegationType: DelegationType; count: number; amountIdr: number }>;
  pendingIdr: number;
  pendingCount: number;
  refundIdr: number;
  refundCount: number;
  /** Verified minus refunds still to be handled. */
  netIdr: number;
}

export interface ReportBenefitRow {
  subject: "PARTICIPANT" | "GUEST";
  ref: string;
  name: string;
  benefit: string;
  quantity: number;
  redeemedAt: string;
  redeemedBy: string;
}

export interface ReportGuestRow {
  invitationRef: string;
  name: string;
  delegationInfo: string | null;
  checkedInAt: string | null;
  checkedInBy: string | null;
}

export interface AdminReportView {
  generatedAt: string;
  event: { title: string; status: string; schedule: EventScheduleView };
  categories: ReportCategorySummary[];
  finance: ReportFinance;
  participants: ReportParticipantRow[];
  benefits: { rows: ReportBenefitRow[]; summary: Array<{ benefit: string; participants: number; guests: number; quantity: number }> };
  guests: { rows: ReportGuestRow[]; total: number; checkedIn: number };
}
