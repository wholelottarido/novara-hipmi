/**
 * Public registration (F05-T02/T03) and private participant access (F05-T04).
 *
 * Server is authoritative: category, price, payment mode, quota and window are read from the database
 * inside one transaction; nothing the browser sends about money or availability is trusted.
 *
 * Atomic reservation: the category row is locked (`SELECT … FOR UPDATE`) before counting slot-holding
 * registrations, so concurrent requests for the last slot are serialized and exactly one wins.
 *
 * Idempotency: the browser sends one random `idempotencyKey` per form. The access token is derived from
 * it with a server secret (HMAC), so a retried/double submit returns the SAME registration and the same
 * private link without ever storing the token (only its SHA-256 hash is stored).
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { FollowAccountKey, RegistrationCreateRequest, RegistrationCreatedView, RegistrationStatusView, RegistrationTicketView } from "@hipmi/contracts";
import { AppError } from "../../http/app-error.js";
import type { Database } from "../../infrastructure/prisma.js";
import { FOLLOW_ACCOUNTS, PROOF_MAX_BYTES } from "@hipmi/contracts";
import type { PrivateStorage } from "../../infrastructure/private-storage.js";
import { detectProofKind } from "../../infrastructure/private-storage.js";
import { computeAvailability, readEventExtras, readSchedule, scheduleSelect, slotHoldingWhere } from "../event-settings/event-settings.js";
import { readManualBank, readManualQris } from "../payment-settings/payment-settings.js";
import { ticketPayload, type TicketCrypto } from "../tickets/ticket-crypto.js";
import { registrationAmounts } from "./amounts.js";

export interface RegistrationServiceOptions {
  db: Database;
  secret: string;
  holdHours: number;
  /** Private proof storage; required for proof uploads. */
  storage?: PrivateStorage;
  /** Decrypts stored ticket tokens to show the participant's QR. */
  tickets?: TicketCrypto;
  /** Queue an organizer email for every uploaded transfer proof (OWN-1209-2; on when ADMIN_NOTIFY_EMAILS is set). */
  notifyAdminsOnProof?: boolean;
  now?: () => Date;
}

/** Attempt states in which a participant may (re)upload a transfer proof. */
const UPLOADABLE_ATTEMPT = new Set(["PENDING_PAYMENT", "PENDING_VERIFICATION", "REJECTED"]);

/** Upload time per required Instagram account (null = missing). */
function followProofMap(rows: Array<{ account: FollowAccountKey; uploadedAt: Date }>): Record<FollowAccountKey, string | null> {
  const map = Object.fromEntries(FOLLOW_ACCOUNTS.map((account) => [account.key, null])) as Record<FollowAccountKey, string | null>;
  for (const row of rows) map[row.account] = row.uploadedAt.toISOString();
  return map;
}

const allFollowed = (rows: Array<{ account: FollowAccountKey }>) => FOLLOW_ACCOUNTS.every((account) => rows.some((row) => row.account === account.key));

function cleanFileName(name: string | undefined): string {
  let decoded = name ?? "";
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep the raw value
  }
  const base = decoded.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const safe = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120);
  return safe || "bukti-transfer";
}

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generatePublicRef(): string {
  let code = "";
  for (const byte of randomBytes(8)) code += REF_ALPHABET[byte % REF_ALPHABET.length];
  return `REG-${code}`;
}

export function hashAccessToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";

const unavailable = (code: string, message: string) => new AppError({ status: 409, code, message });
const categoryFull = () =>
  unavailable("CATEGORY_FULL", "Slot kategori ini sudah penuh, jadi bukti transfer tidak bisa diterima. Jangan transfer; bila sudah terlanjur, hubungi panitia.");

export class RegistrationService {
  private readonly db: Database;
  private readonly secret: string;
  private readonly holdMs: number;
  private readonly now: () => Date;
  private readonly storage: PrivateStorage | undefined;
  private readonly tickets: TicketCrypto | undefined;
  private readonly notifyAdminsOnProof: boolean;

  constructor(options: RegistrationServiceOptions) {
    if (options.secret.length < 32) throw new Error("Registration secret minimal 32 karakter.");
    this.db = options.db;
    this.secret = options.secret;
    this.holdMs = options.holdHours * 60 * 60 * 1000;
    this.now = options.now ?? (() => new Date());
    this.storage = options.storage;
    this.tickets = options.tickets;
    this.notifyAdminsOnProof = options.notifyAdminsOnProof ?? false;
  }

  /** Deterministic per idempotency key, unguessable without the server secret (256-bit HMAC). */
  accessTokenFor(idempotencyKey: string): string {
    return createHmac("sha256", this.secret).update(`registration-access:${idempotencyKey}`, "utf8").digest("base64url");
  }

  async create(input: RegistrationCreateRequest & { email: string }): Promise<{ view: RegistrationCreatedView; created: boolean; registrationId: string }> {
    const accessToken = this.accessTokenFor(input.idempotencyKey);
    const replay = await this.findReplay(input, accessToken);
    if (replay) return replay;

    const now = this.now();
    try {
      return await this.db.$transaction(async (tx) => {
        const event = await tx.event.findFirst({
          orderBy: { createdAt: "desc" },
          select: { id: true, status: true, registrationOpenAt: true, registrationCloseAt: true, publishedContent: true, paymentSettings: { select: { activeMode: true } } }
        });
        const category = event
          ? await tx.category.findFirst({ where: { eventId: event.id, type: input.categoryType }, select: { id: true, title: true, priceIdr: true, memberPriceIdr: true, quota: true, teamSize: true, active: true } })
          : null;
        if (!event || !category) throw unavailable("REGISTRATION_CLOSED", "Pendaftaran kategori ini belum dibuka.");

        // Serialize everyone competing for this category's slots.
        await tx.$queryRaw`SELECT id FROM "Category" WHERE id = ${category.id}::uuid FOR UPDATE`;
        const used = await tx.registration.count({ where: { categoryId: category.id, ...slotHoldingWhere() } });
        const availability = computeAvailability({
          eventStatus: event.status,
          active: category.active,
          quota: category.quota,
          used,
          openAt: event.registrationOpenAt,
          closeAt: event.registrationCloseAt,
          now
        });
        if (availability.state === "full") throw unavailable("CATEGORY_FULL", "Maaf, slot kategori ini sudah penuh.");
        if (availability.state !== "open" || category.priceIdr <= 0) {
          throw unavailable("REGISTRATION_CLOSED", availability.state === "upcoming" ? "Pendaftaran kategori ini belum dibuka." : "Pendaftaran kategori ini sudah ditutup.");
        }

        const mode = event.paymentSettings?.activeMode;
        if (mode !== "MANUAL") {
          // Midtrans checkout is F10-T03; never create a registration that cannot be paid.
          throw new AppError({ status: 503, code: "PAYMENT_METHOD_UNAVAILABLE", message: "Metode pembayaran belum siap. Coba lagi nanti atau hubungi panitia." });
        }

        let members: string[] = [];
        if (input.categoryType === "TOURNAMENT") {
          const size = category.teamSize ?? 0;
          if (size < 1 || input.members.length !== size) {
            throw new AppError({
              status: 422,
              code: "VALIDATION_ERROR",
              message: `Isi nama ${size} pemain.`,
              fieldErrors: { members: [`Isi tepat ${size} nama pemain.`] }
            });
          }
          members = input.members;
        }

        // Server-side total: ticket price by delegation (HIPMI PT UNJ members may have their own price)
        // + the event's flat admin fee at this moment. Both are snapshotted on the registration/attempt.
        const ticketPriceIdr = input.delegationType === "HIPMI_PT" && category.memberPriceIdr ? category.memberPriceIdr : category.priceIdr;
        const adminFeeIdr = readEventExtras(event.publishedContent).adminFeeIdr;
        const amountIdr = ticketPriceIdr + adminFeeIdr;
        const expiresAt = new Date(now.getTime() + this.holdMs);
        const registration = await tx.registration.create({
          data: {
            publicRef: generatePublicRef(),
            eventId: event.id,
            categoryId: category.id,
            modeSnapshot: mode,
            priceSnapshotIdr: ticketPriceIdr,
            contactName: input.contactName,
            email: input.email,
            delegationType: input.delegationType,
            institution: input.institution,
            whatsapp: input.whatsapp,
            teamName: input.categoryType === "TOURNAMENT" ? input.teamName : null,
            status: "PENDING",
            reservationExpiresAt: expiresAt,
            accessTokenHash: hashAccessToken(accessToken),
            idempotencyKey: input.idempotencyKey,
            teamMembers: { create: members.map((name, index) => ({ name, sortOrder: index })) },
            paymentAttempts: { create: { provider: mode, amountIdr, status: "PENDING_PAYMENT", expiresAt } }
          },
          select: { id: true, publicRef: true, status: true }
        });
        // Durable outbox in the same transaction: the confirmation email is sent by the worker afterwards.
        await tx.emailOutbox.create({
          data: { registrationId: registration.id, kind: "REGISTRATION_CONFIRMATION", idempotencyKey: `registration-confirmation:${registration.id}` }
        });
        return {
          created: true,
          registrationId: registration.id,
          view: {
            publicRef: registration.publicRef,
            accessToken,
            status: registration.status,
            category: { type: input.categoryType, title: category.title },
            amountIdr,
            ticketPriceIdr,
            adminFeeIdr,
            paymentMode: mode,
            reservationExpiresAt: expiresAt.toISOString()
          }
        };
      });
    } catch (error) {
      // Two identical submits raced past findReplay: the loser returns the winner's registration.
      if (isUniqueViolation(error)) {
        const replayAfterRace = await this.findReplay(input, accessToken);
        if (replayAfterRace) return replayAfterRace;
      }
      throw error;
    }
  }

  private async findReplay(input: RegistrationCreateRequest & { email: string }, accessToken: string) {
    const existing = await this.db.registration.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      select: {
        id: true,
        publicRef: true,
        status: true,
        email: true,
        priceSnapshotIdr: true,
        modeSnapshot: true,
        reservationExpiresAt: true,
        accessTokenHash: true,
        category: { select: { type: true, title: true } },
        paymentAttempts: { select: { amountIdr: true }, orderBy: { createdAt: "asc" }, take: 1 }
      }
    });
    if (!existing) return null;
    if (existing.category.type !== input.categoryType || existing.email !== input.email || existing.accessTokenHash !== hashAccessToken(accessToken)) {
      throw new AppError({ status: 409, code: "IDEMPOTENCY_MISMATCH", message: "Formulir ini sudah dipakai untuk pendaftaran lain. Muat ulang halaman lalu isi kembali." });
    }
    return {
      created: false,
      registrationId: existing.id,
      view: {
        publicRef: existing.publicRef,
        accessToken,
        status: existing.status,
        category: { type: existing.category.type, title: existing.category.title },
        ...registrationAmounts(existing.priceSnapshotIdr, existing.paymentAttempts[0]?.amountIdr),
        paymentMode: existing.modeSnapshot,
        reservationExpiresAt: existing.reservationExpiresAt?.toISOString() ?? null
      }
    };
  }

  /** Looks a registration up by its private token (never by id, ref or email). */
  async findIdByToken(token: string): Promise<string | null> {
    const row = await this.db.registration.findUnique({ where: { accessTokenHash: hashAccessToken(token) }, select: { id: true } });
    return row?.id ?? null;
  }

  /**
   * `left` = slots nobody holds yet; `full` = no slot for `selfId` (a registration that already holds one, e.g. a
   * re-upload while under review, keeps it).
   */
  private async slotsFor(client: Pick<Database, "registration">, categoryId: string, quota: number, selfId: string): Promise<{ left: number; full: boolean }> {
    const [others, self] = await Promise.all([
      client.registration.count({ where: { categoryId, id: { not: selfId }, ...slotHoldingWhere() } }),
      client.registration.count({ where: { id: selfId, ...slotHoldingWhere() } })
    ]);
    return { left: Math.max(0, quota - others - self), full: others >= quota };
  }

  async statusByToken(token: string): Promise<RegistrationStatusView | null> {
    const row = await this.db.registration.findUnique({
      where: { accessTokenHash: hashAccessToken(token) },
      select: {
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
        reservationExpiresAt: true,
        createdAt: true,
        id: true,
        categoryId: true,
        followProofs: { select: { account: true, uploadedAt: true } },
        event: { select: { title: true, ...scheduleSelect, paymentSettings: { select: { manualBankConfig: true } } } },
        category: { select: { type: true, title: true, quota: true } },
        teamMembers: { select: { name: true }, orderBy: { sortOrder: "asc" } },
        ticket: { select: { status: true, issuedAt: true } },
        paymentAttempts: {
          select: {
            status: true,
            expiresAt: true,
            amountIdr: true,
            proofs: { select: { version: true, status: true, uploadedAt: true, originalName: true, rejectionReason: true }, orderBy: { version: "desc" }, take: 1 }
          },
          orderBy: { createdAt: "desc" },
          take: 1
        }
      }
    });
    if (!row) return null;
    const now = this.now();
    const expired = row.status === "PENDING" && row.reservationExpiresAt !== null && row.reservationExpiresAt <= now;
    const payment = row.paymentAttempts[0];
    const proof = payment?.proofs[0];
    const awaitingManual = row.modeSnapshot === "MANUAL" && row.status === "PENDING" && !expired;
    const instructions = awaitingManual ? readManualBank(row.event.paymentSettings?.manualBankConfig) : null;
    const qris = awaitingManual ? readManualQris(row.event.paymentSettings?.manualBankConfig) : null;
    const slots = awaitingManual ? await this.slotsFor(this.db, row.categoryId, row.category.quota, row.id) : null;
    return {
      publicRef: row.publicRef,
      status: expired ? "EXPIRED" : row.status,
      event: { title: row.event.title, schedule: readSchedule(row.event) },
      category: { type: row.category.type, title: row.category.title },
      teamName: row.teamName,
      contactName: row.contactName,
      members: row.teamMembers.map((member) => member.name),
      email: row.email,
      delegationType: row.delegationType,
      institution: row.institution,
      ...registrationAmounts(row.priceSnapshotIdr, payment?.amountIdr),
      paymentMode: row.modeSnapshot,
      payment: payment ? { status: payment.status, expiresAt: payment.expiresAt?.toISOString() ?? null } : null,
      reservationExpiresAt: row.reservationExpiresAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      paymentInstructions: instructions,
      qris: qris ? { merchantName: qris.merchantName, version: qris.updatedAt } : null,
      latestProof: proof
        ? { version: proof.version, status: proof.status, uploadedAt: proof.uploadedAt.toISOString(), originalName: proof.originalName, rejectionReason: proof.rejectionReason }
        : null,
      canUploadProof: Boolean((instructions || qris) && payment && UPLOADABLE_ATTEMPT.has(payment.status) && allFollowed(row.followProofs) && !slots?.full),
      slots: slots ? { left: slots.left, full: slots.full } : null,
      whatsapp: row.whatsapp,
      followProofs: followProofMap(row.followProofs),
      canUploadFollowProof: row.status === "PENDING" && !expired,
      whatsappGroupUrl:
        row.status === "CONFIRMED" && row.ticket?.status === "ISSUED" ? readEventExtras(row.event.publishedContent).whatsappGroups[row.category.type] || null : null,
      ticket: row.ticket ? { status: row.ticket.status, issuedAt: row.ticket.issuedAt.toISOString() } : null
    };
  }

  /**
   * Stores a transfer proof for the registration behind `token` (F06-T02).
   * An upload never marks a payment as paid: it only moves the attempt to PENDING_VERIFICATION for an admin.
   * The upload is what takes a slot (OWN-1209-1): it is refused when the category is already full with paid or
   * under-review registrations. A rejection frees the slot again and restarts the payment deadline.
   */
  async uploadProof(input: { token: string; bytes: Buffer; declaredType: string | undefined; fileName: string | undefined }): Promise<{ registrationId: string; version: number }> {
    if (!this.storage) throw new Error("Private storage belum dikonfigurasi.");
    const registration = await this.db.registration.findUnique({
      where: { accessTokenHash: hashAccessToken(input.token) },
      select: {
        id: true,
        status: true,
        modeSnapshot: true,
        reservationExpiresAt: true,
        categoryId: true,
        category: { select: { quota: true } },
        event: { select: { paymentSettings: { select: { manualBankConfig: true } } } },
        paymentAttempts: { select: { id: true, status: true }, orderBy: { createdAt: "desc" }, take: 1 },
        followProofs: { select: { account: true } }
      }
    });
    if (!registration) throw new AppError({ status: 401, code: "NO_ACCESS", message: "Buka tautan status pribadi Anda untuk mengunggah bukti." });
    const now = this.now();
    const attempt = registration.paymentAttempts[0];
    if (registration.modeSnapshot !== "MANUAL" || !attempt) {
      throw unavailable("PROOF_NOT_ALLOWED", "Pendaftaran ini tidak memakai transfer manual.");
    }
    if (attempt.status === "PAID" || registration.status === "CONFIRMED") throw unavailable("ALREADY_PAID", "Pembayaran ini sudah terverifikasi.");
    if (registration.status !== "PENDING" || (registration.reservationExpiresAt && registration.reservationExpiresAt <= now)) {
      throw unavailable("RESERVATION_EXPIRED", "Batas waktu pembayaran sudah lewat. Hubungi panitia atau daftar ulang bila slot masih tersedia.");
    }
    if (!UPLOADABLE_ATTEMPT.has(attempt.status)) throw unavailable("PROOF_NOT_ALLOWED", "Bukti belum bisa diunggah untuk pembayaran ini.");
    if (!allFollowed(registration.followProofs)) {
      throw unavailable("FOLLOW_PROOF_REQUIRED", "Unggah screenshot follow Instagram HIPMI PT UNJ dan SKITRAW terlebih dahulu.");
    }
    const channels = registration.event.paymentSettings?.manualBankConfig;
    if (!readManualBank(channels) && !readManualQris(channels)) {
      throw unavailable("PAYMENT_NOT_CONFIGURED", "Rekening/QRIS resmi belum tersedia. Jangan bayar sebelum instruksi resmi tampil.");
    }

    // Cheap early answer; the authoritative check runs again under the category lock below.
    if ((await this.slotsFor(this.db, registration.categoryId, registration.category.quota, registration.id)).full) throw categoryFull();

    if (input.bytes.length === 0) throw new AppError({ status: 422, code: "PROOF_EMPTY", message: "Pilih file bukti transfer." });
    if (input.bytes.length > PROOF_MAX_BYTES) throw new AppError({ status: 413, code: "PAYLOAD_TOO_LARGE", message: "Ukuran file maksimal 5 MB." });
    const kind = detectProofKind(input.bytes);
    if (!kind || (input.declaredType && input.declaredType.split(";")[0]?.trim() !== kind.mimeType)) {
      throw new AppError({ status: 422, code: "PROOF_TYPE_INVALID", message: "File harus berupa foto PNG/JPG atau PDF yang valid." });
    }

    const stored = await this.storage.saveProof(input.bytes, kind);
    try {
      const version = await this.db.$transaction(async (tx) => {
        // Serialize everyone competing for this category's slots (same lock as registration), then this attempt.
        await tx.$queryRaw`SELECT id FROM "Category" WHERE id = ${registration.categoryId}::uuid FOR UPDATE`;
        if ((await this.slotsFor(tx, registration.categoryId, registration.category.quota, registration.id)).full) throw categoryFull();
        await tx.$queryRaw`SELECT id FROM "PaymentAttempt" WHERE id = ${attempt.id}::uuid FOR UPDATE`;
        const fresh = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id }, select: { status: true } });
        if (!UPLOADABLE_ATTEMPT.has(fresh.status)) throw unavailable("PROOF_NOT_ALLOWED", "Pembayaran ini sedang atau sudah diproses.");
        const last = await tx.paymentProof.findFirst({ where: { paymentAttemptId: attempt.id }, orderBy: { version: "desc" }, select: { version: true } });
        const next = (last?.version ?? 0) + 1;
        await tx.paymentProof.updateMany({ where: { paymentAttemptId: attempt.id, status: "PENDING" }, data: { status: "SUPERSEDED" } });
        const created = await tx.paymentProof.create({
          select: { id: true },
          data: {
            paymentAttemptId: attempt.id,
            version: next,
            privateStorageKey: stored.key,
            originalName: cleanFileName(input.fileName),
            mimeType: kind.mimeType,
            sizeBytes: input.bytes.length,
            sha256: stored.sha256
          }
        });
        await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: "PENDING_VERIFICATION" } });
        await tx.registration.update({ where: { id: registration.id }, data: { reservationExpiresAt: null } });
        if (this.notifyAdminsOnProof) {
          // Same transaction as the proof: one organizer notice per upload, never lost, never doubled.
          await tx.emailOutbox.create({ data: { registrationId: registration.id, kind: "ADMIN_PAYMENT_NOTIFICATION", idempotencyKey: `admin-proof:${created.id}` } });
        }
        return next;
      });
      return { registrationId: registration.id, version };
    } catch (error) {
      await this.storage.remove(stored.key);
      throw error;
    }
  }

  /**
   * Screenshot proving the participant follows a required Instagram account. One current file per
   * account (a re-upload replaces it) while the registration still awaits payment.
   */
  async uploadFollowProof(input: { token: string; account: FollowAccountKey; bytes: Buffer; declaredType: string | undefined }): Promise<{ registrationId: string; replaced: boolean }> {
    if (!this.storage) throw new Error("Private storage belum dikonfigurasi.");
    const registration = await this.db.registration.findUnique({
      where: { accessTokenHash: hashAccessToken(input.token) },
      select: { id: true, status: true, reservationExpiresAt: true }
    });
    if (!registration) throw new AppError({ status: 401, code: "NO_ACCESS", message: "Buka tautan status pribadi Anda untuk mengunggah bukti." });
    if (registration.status === "CONFIRMED") throw unavailable("ALREADY_PAID", "Pembayaran ini sudah terverifikasi.");
    if (registration.status !== "PENDING" || (registration.reservationExpiresAt && registration.reservationExpiresAt <= this.now())) {
      throw unavailable("RESERVATION_EXPIRED", "Batas waktu pembayaran sudah lewat. Hubungi panitia atau daftar ulang bila slot masih tersedia.");
    }
    if (input.bytes.length === 0) throw new AppError({ status: 422, code: "PROOF_EMPTY", message: "Pilih screenshot follow Instagram." });
    if (input.bytes.length > PROOF_MAX_BYTES) throw new AppError({ status: 413, code: "PAYLOAD_TOO_LARGE", message: "Ukuran file maksimal 5 MB." });
    const kind = detectProofKind(input.bytes);
    if (!kind || kind.mimeType === "application/pdf" || (input.declaredType && input.declaredType.split(";")[0]?.trim() !== kind.mimeType)) {
      throw new AppError({ status: 422, code: "PROOF_TYPE_INVALID", message: "Screenshot harus berupa gambar PNG/JPG yang valid." });
    }

    const stored = await this.storage.saveFollowProof(input.bytes, kind);
    let previousKey: string | null = null;
    try {
      await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Registration" WHERE id = ${registration.id}::uuid FOR UPDATE`;
        const fresh = await tx.registration.findUniqueOrThrow({ where: { id: registration.id }, select: { status: true } });
        if (fresh.status !== "PENDING") throw unavailable("PROOF_NOT_ALLOWED", "Pendaftaran ini sudah diproses.");
        const existing = await tx.followProof.findUnique({
          where: { registrationId_account: { registrationId: registration.id, account: input.account } },
          select: { privateStorageKey: true }
        });
        previousKey = existing?.privateStorageKey ?? null;
        const data = { privateStorageKey: stored.key, mimeType: kind.mimeType, sizeBytes: input.bytes.length, sha256: stored.sha256, uploadedAt: this.now() };
        await tx.followProof.upsert({
          where: { registrationId_account: { registrationId: registration.id, account: input.account } },
          create: { registrationId: registration.id, account: input.account, ...data },
          update: data
        });
      });
    } catch (error) {
      await this.storage.remove(stored.key);
      throw error;
    }
    if (previousKey) await this.storage.remove(previousKey);
    return { registrationId: registration.id, replaced: previousKey !== null };
  }

  /** The organizer's QRIS image, only for a registration that is still expected to pay manually. */
  async qrisForToken(token: string): Promise<{ storageKey: string; mimeType: string } | null> {
    const row = await this.db.registration.findUnique({
      where: { accessTokenHash: hashAccessToken(token) },
      select: { status: true, modeSnapshot: true, reservationExpiresAt: true, event: { select: { paymentSettings: { select: { manualBankConfig: true } } } } }
    });
    if (!row || row.modeSnapshot !== "MANUAL" || row.status !== "PENDING") return null;
    if (row.reservationExpiresAt && row.reservationExpiresAt <= this.now()) return null;
    const qris = readManualQris(row.event.paymentSettings?.manualBankConfig);
    return qris ? { storageKey: qris.storageKey, mimeType: qris.mimeType } : null;
  }

  /** The participant's QR ticket: only for a confirmed registration with an issued ticket. */
  async ticketByToken(token: string): Promise<RegistrationTicketView | null> {
    if (!this.tickets) throw new Error("Ticket crypto belum dikonfigurasi.");
    const row = await this.db.registration.findUnique({
      where: { accessTokenHash: hashAccessToken(token) },
      select: {
        publicRef: true,
        status: true,
        teamName: true,
        contactName: true,
        event: { select: { title: true, ...scheduleSelect } },
        category: { select: { type: true, title: true } },
        teamMembers: { select: { name: true }, orderBy: { sortOrder: "asc" } },
        ticket: { select: { status: true, issuedAt: true, encryptedToken: true } }
      }
    });
    if (!row || row.status !== "CONFIRMED" || row.ticket?.status !== "ISSUED") return null;
    return {
      payload: ticketPayload(this.tickets.decrypt(row.ticket.encryptedToken)),
      publicRef: row.publicRef,
      issuedAt: row.ticket.issuedAt.toISOString(),
      holder: row.teamName ?? row.contactName,
      members: row.teamMembers.map((member) => member.name),
      category: { type: row.category.type, title: row.category.title },
      event: { title: row.event.title, schedule: readSchedule(row.event) }
    };
  }

  /**
   * "Tiket saya" by registration number + registrant email. Returns the private access token (to set the
   * participant cookie) or null. Both values must match; the email comparison is constant-time.
   */
  async lookup(publicRef: string, email: string): Promise<string | null> {
    const row = await this.db.registration.findUnique({ where: { publicRef }, select: { email: true, idempotencyKey: true, accessTokenHash: true } });
    const expected = createHash("sha256").update(row?.email ?? "\u0000no-registration", "utf8").digest();
    const given = createHash("sha256").update(email, "utf8").digest();
    if (!row || !timingSafeEqual(expected, given) || !row.idempotencyKey) return null;
    const token = this.accessTokenFor(row.idempotencyKey);
    return hashAccessToken(token) === row.accessTokenHash ? token : null;
  }
}
