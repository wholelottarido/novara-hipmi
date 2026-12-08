import {
  EXPECTED_VERSION_HEADER,
  QRIS_MAX_BYTES,
  QRIS_MERCHANT_HEADER,
  QRIS_MIME_TYPES,
  STEP_UP_TOKEN_HEADER,
  manualBankConfigSchema,
  qrisMerchantSchema,
  type ManualQrisView,
  manualBankUpdateRequestSchema,
  paymentModeChangeRequestSchema,
  type ManualBankView,
  type AdminRole,
  type PaymentModeChangeRequest
} from "@hipmi/contracts";
import express, { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { hashClientIp } from "../../auth/admin-auth-http.js";
import type { AuditRecorder } from "../../auth/audit.js";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { hashSessionToken } from "../../auth/session-crypto.js";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import type { Database } from "../../infrastructure/prisma.js";
import { detectProofKind, type PrivateStorage } from "../../infrastructure/private-storage.js";
import { BANK_SCOPE, PAYMENT_MODE_SCOPE, consumeGrantIn, stepUpRequiredError } from "../step-up/step-up.js";

/** Stored JSON → validated view; anything malformed counts as "not configured" (never shown half-valid). */
export function readManualBank(value: unknown): ManualBankView | null {
  const parsed = manualBankConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Static QRIS stored next to the bank fields in `PaymentSettings.manualBankConfig.qris`. */
const storedQrisSchema = z.object({
  storageKey: z.string().regex(/^qris\/[0-9a-f-]{36}\.(png|jpg)$/),
  mimeType: z.enum(["image/png", "image/jpeg"]),
  merchantName: qrisMerchantSchema,
  updatedAt: z.string()
});
export type StoredQris = z.infer<typeof storedQrisSchema>;

export function readManualQris(value: unknown): StoredQris | null {
  if (!value || typeof value !== "object") return null;
  const parsed = storedQrisSchema.safeParse((value as { qris?: unknown }).qris);
  return parsed.success ? parsed.data : null;
}

const qrisView = (qris: StoredQris | null): ManualQrisView | null => (qris ? { merchantName: qris.merchantName, updatedAt: qris.updatedAt } : null);

export type PaymentModeName = "MANUAL" | "MIDTRANS";

export interface PaymentSettingsView {
  event: { slug: string; title: string; status: string };
  activeMode: PaymentModeName;
  midtransReady: boolean;
  version: number;
  updatedAt: string;
  updatedBy: string | null;
  /** Open attempts per provider. Mode changes affect only new registrations, so these keep their provider. */
  pendingByProvider: Record<PaymentModeName, number>;
  /** True when a mode change endpoint is available (developer step-up + versioned update). */
  changeAvailable: boolean;
  /** Official account for manual transfers; null until a developer sets it. */
  manualBank: ManualBankView | null;
  /** Organizer's static QRIS; null until a developer uploads it. */
  manualQris: ManualQrisView | null;
}

export interface PaymentSettingsReader {
  read(): Promise<PaymentSettingsView | null>;
  /** Stored QRIS of the current event (for the developer preview). */
  readQris?(): Promise<StoredQris | null>;
}

export interface PaymentModeChangeInput extends PaymentModeChangeRequest {
  adminId: string;
  ipHash: string;
  grantToken: string | undefined;
  requestId?: string;
}

export interface ManualBankChangeInput {
  bank: ManualBankView;
  expectedVersion: number;
  adminId: string;
  ipHash: string;
  grantToken: string | undefined;
  requestId?: string;
}

export interface ManualQrisChangeInput {
  /** Image bytes for an update; omitted to remove the QRIS. */
  image?: { bytes: Buffer; declaredType: string | undefined; merchantName: string };
  expectedVersion: number;
  adminId: string;
  ipHash: string;
  grantToken: string | undefined;
  requestId?: string;
}

export interface PaymentModeWriter {
  /** Throws AppError: STEP_UP_REQUIRED, VERSION_CONFLICT, MODE_UNCHANGED, MIDTRANS_NOT_READY, PAYMENT_SETTINGS_NOT_CONFIGURED. */
  change(input: PaymentModeChangeInput): Promise<{ from: PaymentModeName; to: PaymentModeName; version: number }>;
  /** Sets the official manual-transfer account (developer step-up `payment-bank:change`). */
  updateBank(input: ManualBankChangeInput): Promise<{ version: number; bank: ManualBankView }>;
  /** Sets (image) or removes (no image) the static QRIS (same developer step-up scope as the bank account). */
  updateQris(input: ManualQrisChangeInput): Promise<{ version: number; qris: ManualQrisView | null }>;
}

const OPEN_STATUSES = ["PENDING_PAYMENT", "PENDING_VERIFICATION", "NEEDS_REVIEW"] as const;

/** Single-event MVP: the settings of the most recently created event. */
async function latestEventId(db: Pick<Database, "event">): Promise<string | null> {
  const event = await db.event.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true } });
  return event?.id ?? null;
}

export class PrismaPaymentSettingsReader implements PaymentSettingsReader {
  constructor(private readonly db: Database) {}

  async readQris(): Promise<StoredQris | null> {
    const eventId = await latestEventId(this.db);
    const settings = eventId ? await this.db.paymentSettings.findUnique({ where: { eventId }, select: { manualBankConfig: true } }) : null;
    return readManualQris(settings?.manualBankConfig);
  }

  async read(): Promise<PaymentSettingsView | null> {
    const event = await this.db.event.findFirst({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        paymentSettings: {
          select: { activeMode: true, midtransReady: true, version: true, updatedAt: true, manualBankConfig: true, updatedBy: { select: { email: true } } }
        }
      }
    });
    if (!event?.paymentSettings) return null;

    const grouped = await this.db.paymentAttempt.groupBy({
      by: ["provider"],
      where: { status: { in: [...OPEN_STATUSES] }, registration: { eventId: event.id } },
      _count: { _all: true }
    });
    const pendingByProvider: Record<PaymentModeName, number> = { MANUAL: 0, MIDTRANS: 0 };
    for (const row of grouped) pendingByProvider[row.provider] = row._count._all;

    const settings = event.paymentSettings;
    return {
      event: { slug: event.slug, title: event.title, status: event.status },
      activeMode: settings.activeMode,
      midtransReady: settings.midtransReady,
      version: settings.version,
      updatedAt: settings.updatedAt.toISOString(),
      updatedBy: settings.updatedBy?.email ?? null,
      pendingByProvider,
      changeAvailable: true,
      manualBank: readManualBank(settings.manualBankConfig),
      manualQris: qrisView(readManualQris(settings.manualBankConfig))
    };
  }
}

/**
 * Atomic, versioned mode change (PROJECT_SPEC §7.2–7.3).
 * One transaction: consume the step-up grant → check state → conditional UPDATE on `version` → audit.
 * Any failure rolls everything back, including the grant consumption, so the developer can retry
 * (e.g. after reloading on a version conflict) without re-entering the password within the grant TTL.
 * Only PaymentSettings changes; existing registrations/attempts keep their provider snapshot.
 */
export class PrismaPaymentModeWriter implements PaymentModeWriter {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date = () => new Date(),
    private readonly storage?: PrivateStorage
  ) {}

  async change(input: PaymentModeChangeInput) {
    const token = input.grantToken?.trim();
    if (!token) throw stepUpRequiredError();
    const now = this.now();

    return this.db.$transaction(async (tx) => {
      const consumed = await consumeGrantIn(tx, {
        adminId: input.adminId,
        tokenHash: hashSessionToken(token),
        scope: PAYMENT_MODE_SCOPE,
        ipHash: input.ipHash,
        now
      });
      if (!consumed) throw stepUpRequiredError();

      const eventId = await latestEventId(tx);
      const settings = eventId ? await tx.paymentSettings.findUnique({ where: { eventId } }) : null;
      if (!settings) {
        throw new AppError({ status: 404, code: "PAYMENT_SETTINGS_NOT_CONFIGURED", message: "Pengaturan pembayaran belum dibuat untuk acara ini." });
      }
      if (settings.version !== input.expectedVersion) throw versionConflict();
      if (settings.activeMode === input.activeMode) {
        throw new AppError({ status: 409, code: "MODE_UNCHANGED", message: "Metode tersebut sudah aktif." });
      }
      if (input.activeMode === "MIDTRANS" && !settings.midtransReady) {
        throw new AppError({
          status: 409,
          code: "MIDTRANS_NOT_READY",
          message: "Midtrans belum siap (verifikasi merchant dan uji kesiapan belum selesai). Metode tidak diubah."
        });
      }

      const updated = await tx.paymentSettings.updateMany({
        where: { id: settings.id, version: input.expectedVersion },
        data: { activeMode: input.activeMode, version: { increment: 1 }, updatedById: input.adminId }
      });
      if (updated.count !== 1) throw versionConflict();

      const version = input.expectedVersion + 1;
      await tx.auditLog.create({
        data: {
          actorId: input.adminId,
          eventType: "PAYMENT_MODE_CHANGED",
          entityType: "PaymentSettings",
          entityId: settings.id,
          reason: input.reason,
          ipHash: input.ipHash,
          ...(input.requestId ? { requestId: input.requestId } : {}),
          oldValues: { activeMode: settings.activeMode, version: settings.version },
          newValues: { activeMode: input.activeMode, version }
        }
      });
      return { from: settings.activeMode, to: input.activeMode, version };
    });
  }

  updateBank(input: ManualBankChangeInput) {
    return PrismaManualBankWriter.update(this.db, input, this.now());
  }

  updateQris(input: ManualQrisChangeInput) {
    if (!this.storage) throw new Error("Private storage belum dikonfigurasi.");
    return PrismaManualBankWriter.updateQris(this.db, this.storage, input, this.now());
  }
}

const toJson = (bank: ManualBankView | null) => (bank ? { ...bank } : null);

export class PrismaManualBankWriter {
  static async update(db: Database, input: ManualBankChangeInput, now: Date): Promise<{ version: number; bank: ManualBankView }> {
    const token = input.grantToken?.trim();
    if (!token) throw stepUpRequiredError();
    return db.$transaction(async (tx) => {
      const consumed = await consumeGrantIn(tx, { adminId: input.adminId, tokenHash: hashSessionToken(token), scope: BANK_SCOPE, ipHash: input.ipHash, now });
      if (!consumed) throw stepUpRequiredError();
      const eventId = await latestEventId(tx);
      const settings = eventId ? await tx.paymentSettings.findUnique({ where: { eventId } }) : null;
      if (!settings) {
        throw new AppError({ status: 404, code: "PAYMENT_SETTINGS_NOT_CONFIGURED", message: "Pengaturan pembayaran belum dibuat untuk acara ini." });
      }
      if (settings.version !== input.expectedVersion) throw versionConflict();
      const updated = await tx.paymentSettings.updateMany({
        where: { id: settings.id, version: input.expectedVersion },
        // Keep an existing QRIS: bank and QRIS are independent channels stored in the same JSON.
        data: { manualBankConfig: { ...input.bank, ...qrisField(readManualQris(settings.manualBankConfig)) }, version: { increment: 1 }, updatedById: input.adminId }
      });
      if (updated.count !== 1) throw versionConflict();
      const version = input.expectedVersion + 1;
      // The account itself is audited: changing where participants send money must stay traceable.
      await tx.auditLog.create({
        data: {
          actorId: input.adminId,
          eventType: "PAYMENT_BANK_CHANGED",
          entityType: "PaymentSettings",
          entityId: settings.id,
          ipHash: input.ipHash,
          ...(input.requestId ? { requestId: input.requestId } : {}),
          oldValues: { bank: toJson(readManualBank(settings.manualBankConfig)), version: settings.version },
          newValues: { bank: { ...input.bank }, version }
        }
      });
      return { version, bank: input.bank };
    });
  }

  static async updateQris(db: Database, storage: PrivateStorage, input: ManualQrisChangeInput, now: Date): Promise<{ version: number; qris: ManualQrisView | null }> {
    const token = input.grantToken?.trim();
    if (!token) throw stepUpRequiredError();
    let stored: { key: string; mimeType: "image/png" | "image/jpeg" } | null = null;
    if (input.image) {
      const kind = detectProofKind(input.image.bytes);
      if (!kind || kind.mimeType === "application/pdf" || (input.image.declaredType && input.image.declaredType.split(";")[0]?.trim() !== kind.mimeType)) {
        throw new AppError({ status: 422, code: "QRIS_TYPE_INVALID", message: "Gambar QRIS harus berupa PNG atau JPG yang valid." });
      }
      if (input.image.bytes.length > QRIS_MAX_BYTES) throw new AppError({ status: 413, code: "PAYLOAD_TOO_LARGE", message: "Ukuran gambar QRIS maksimal 2 MB." });
      const saved = await storage.saveQris(input.image.bytes, kind);
      stored = { key: saved.key, mimeType: kind.mimeType };
    }
    try {
      const result = await db.$transaction(async (tx) => {
        const consumed = await consumeGrantIn(tx, { adminId: input.adminId, tokenHash: hashSessionToken(token), scope: BANK_SCOPE, ipHash: input.ipHash, now });
        if (!consumed) throw stepUpRequiredError();
        const eventId = await latestEventId(tx);
        const settings = eventId ? await tx.paymentSettings.findUnique({ where: { eventId } }) : null;
        if (!settings) {
          throw new AppError({ status: 404, code: "PAYMENT_SETTINGS_NOT_CONFIGURED", message: "Pengaturan pembayaran belum dibuat untuk acara ini." });
        }
        if (settings.version !== input.expectedVersion) throw versionConflict();
        const previous = readManualQris(settings.manualBankConfig);
        if (!stored && !previous) throw new AppError({ status: 409, code: "QRIS_NOT_SET", message: "QRIS belum terpasang." });
        const next: StoredQris | null = stored && input.image
          ? { storageKey: stored.key, mimeType: stored.mimeType, merchantName: input.image.merchantName, updatedAt: now.toISOString() }
          : null;
        const bank = readManualBank(settings.manualBankConfig);
        const json = { ...(bank ?? {}), ...qrisField(next) };
        const updated = await tx.paymentSettings.updateMany({
          where: { id: settings.id, version: input.expectedVersion },
          data: { manualBankConfig: Object.keys(json).length ? json : Prisma.DbNull, version: { increment: 1 }, updatedById: input.adminId }
        });
        if (updated.count !== 1) throw versionConflict();
        const version = input.expectedVersion + 1;
        await tx.auditLog.create({
          data: {
            actorId: input.adminId,
            eventType: next ? "PAYMENT_QRIS_CHANGED" : "PAYMENT_QRIS_REMOVED",
            entityType: "PaymentSettings",
            entityId: settings.id,
            ipHash: input.ipHash,
            ...(input.requestId ? { requestId: input.requestId } : {}),
            oldValues: { qris: previous ? { merchantName: previous.merchantName, storageKey: previous.storageKey } : null, version: settings.version },
            newValues: { qris: next ? { merchantName: next.merchantName, storageKey: next.storageKey } : null, version }
          }
        });
        return { version, previous, next };
      });
      // The replaced image is no longer referenced; remove it only after the commit.
      if (result.previous) await storage.remove(result.previous.storageKey);
      return { version: result.version, qris: qrisView(result.next) };
    } catch (error) {
      if (stored) await storage.remove(stored.key);
      throw error;
    }
  }
}

const qrisField = (qris: StoredQris | null) => (qris ? { qris: { ...qris } } : {});

function versionConflict(): AppError {
  return new AppError({
    status: 409,
    code: "VERSION_CONFLICT",
    message: "Pengaturan sudah diubah oleh orang lain. Muat ulang halaman lalu periksa lagi sebelum menyimpan."
  });
}

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

/** Developer-only. Ordinary ADMIN sessions get 403 (audited by requireAdmin) even via direct API calls. */
export function createPaymentSettingsRouter(options: {
  reader: PaymentSettingsReader;
  writer?: PaymentModeWriter;
  audit?: AuditRecorder;
  sessionSecret?: string;
  /** Private storage, for the developer QRIS preview. */
  storage?: PrivateStorage;
  requireAdmin: (...roles: AdminRole[]) => RequestHandler;
}) {
  const router = Router();
  router.get("/", options.requireAdmin("DEVELOPER"), async (_request, response) => {
    const view = await options.reader.read();
    response.setHeader("Cache-Control", "no-store");
    if (!view) {
      throw new AppError({ status: 404, code: "PAYMENT_SETTINGS_NOT_CONFIGURED", message: "Pengaturan pembayaran belum dibuat untuk acara ini." });
    }
    response.status(200).json({ data: { ...view, changeAvailable: Boolean(options.writer) } });
  });

  const { writer, audit, sessionSecret } = options;
  if (writer && audit && sessionSecret) {
    router.patch("/", options.requireAdmin("DEVELOPER"), validate("body", paymentModeChangeRequestSchema), async (request, response) => {
      const session = request.adminSession as StoredAdminSession;
      const body = request.body as PaymentModeChangeRequest;
      const ipHash = hashClientIp(request, sessionSecret);
      const header = request.headers[STEP_UP_TOKEN_HEADER];
      response.setHeader("Cache-Control", "no-store");
      try {
        const result = await writer.change({
          ...body,
          adminId: session.admin.id,
          ipHash,
          grantToken: typeof header === "string" ? header : undefined,
          ...requestIdOf(request)
        });
        response.status(200).json({ data: { activeMode: result.to, previousMode: result.from, version: result.version } });
      } catch (error) {
        if (error instanceof AppError) {
          // Rejected attempts are audited outside the rolled-back transaction (never the token or password).
          await audit.record({
            actorId: session.admin.id,
            eventType: "PAYMENT_MODE_CHANGE_REJECTED",
            entityType: "PaymentSettings",
            reason: error.code,
            ...requestIdOf(request),
            ipHash,
            newValues: { requestedMode: body.activeMode, expectedVersion: body.expectedVersion }
          });
        }
        throw error;
      }
    });
  }
  if (writer && audit && sessionSecret) {
    router.put("/bank", options.requireAdmin("DEVELOPER"), validate("body", manualBankUpdateRequestSchema), async (request, response) => {
      const session = request.adminSession as StoredAdminSession;
      const { expectedVersion, ...bank } = request.body as ManualBankView & { expectedVersion: number };
      const ipHash = hashClientIp(request, sessionSecret);
      const header = request.headers[STEP_UP_TOKEN_HEADER];
      response.setHeader("Cache-Control", "no-store");
      try {
        const result = await writer.updateBank({
          bank,
          expectedVersion,
          adminId: session.admin.id,
          ipHash,
          grantToken: typeof header === "string" ? header : undefined,
          ...requestIdOf(request)
        });
        response.status(200).json({ data: result });
      } catch (error) {
        if (error instanceof AppError) {
          await audit.record({
            actorId: session.admin.id,
            eventType: "PAYMENT_BANK_CHANGE_REJECTED",
            entityType: "PaymentSettings",
            reason: error.code,
            ...requestIdOf(request),
            ipHash
          });
        }
        throw error;
      }
    });
  }
  if (writer && audit && sessionSecret) {
    const qrisHandler = (remove: boolean): RequestHandler => async (request, response) => {
      const session = request.adminSession as StoredAdminSession;
      const ipHash = hashClientIp(request, sessionSecret);
      const header = (name: string) => {
        const value = request.headers[name];
        return typeof value === "string" ? value : undefined;
      };
      const expectedVersion = Number(header(EXPECTED_VERSION_HEADER));
      if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
        throw new AppError({ status: 422, code: "VALIDATION_ERROR", message: "Versi pengaturan tidak valid. Muat ulang halaman." });
      }
      let image: ManualQrisChangeInput["image"];
      if (!remove) {
        let merchant = header(QRIS_MERCHANT_HEADER) ?? "";
        try {
          merchant = decodeURIComponent(merchant);
        } catch {
          merchant = "";
        }
        const parsed = qrisMerchantSchema.safeParse(merchant);
        if (!parsed.success) {
          throw new AppError({ status: 422, code: "VALIDATION_ERROR", message: "Nama merchant QRIS tidak valid.", fieldErrors: { merchantName: [parsed.error.issues[0]?.message ?? "Tidak valid."] } });
        }
        const body: unknown = request.body;
        image = { bytes: Buffer.isBuffer(body) ? body : Buffer.alloc(0), declaredType: request.headers["content-type"], merchantName: parsed.data };
      }
      response.setHeader("Cache-Control", "no-store");
      try {
        const result = await writer.updateQris({
          ...(image ? { image } : {}),
          expectedVersion,
          adminId: session.admin.id,
          ipHash,
          grantToken: header(STEP_UP_TOKEN_HEADER),
          ...requestIdOf(request)
        });
        response.status(200).json({ data: result });
      } catch (error) {
        if (error instanceof AppError) {
          await audit.record({ actorId: session.admin.id, eventType: "PAYMENT_QRIS_CHANGE_REJECTED", entityType: "PaymentSettings", reason: error.code, ...requestIdOf(request), ipHash });
        }
        throw error;
      }
    };
    router.put("/qris", options.requireAdmin("DEVELOPER"), express.raw({ type: [...QRIS_MIME_TYPES], limit: QRIS_MAX_BYTES }), qrisHandler(false));
    router.delete("/qris", options.requireAdmin("DEVELOPER"), qrisHandler(true));
  }

  const { storage } = options;
  if (storage) {
    router.get("/qris", options.requireAdmin("DEVELOPER"), async (_request, response) => {
      const qris = await options.reader.readQris?.();
      if (!qris) throw new AppError({ status: 404, code: "QRIS_NOT_SET", message: "QRIS belum terpasang." });
      const file = await storage.open(qris.storageKey);
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("Content-Type", qris.mimeType);
      response.setHeader("X-Content-Type-Options", "nosniff");
      file.stream.pipe(response);
    });
  }

  return router;
}
