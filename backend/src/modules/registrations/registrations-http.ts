import {
  FOLLOW_PROOF_MIME_TYPES,
  followAccountSchema,
  PROOF_FILENAME_HEADER,
  PROOF_MAX_BYTES,
  PROOF_MIME_TYPES,
  registrationAccessRequestSchema,
  registrationCreateRequestSchema,
  registrationLookupRequestSchema,
  type RegistrationCreateRequest
} from "@hipmi/contracts";
import express, { Router, type CookieOptions, type Request } from "express";
import { hashClientIp, readCookie } from "../../auth/admin-auth-http.js";
import type { AuditRecorder } from "../../auth/audit.js";
import { FailureLimiter } from "../../auth/rate-limiter.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import type { PrivateStorage } from "../../infrastructure/private-storage.js";
import type { RegistrationService } from "./registrations.js";

const WINDOW_MS = 15 * 60 * 1000;

export function participantCookieName(secure: boolean): string {
  return secure ? "__Host-hipmi_reg" : "hipmi_reg";
}

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

const rateLimited = (retryAfterMs: number) =>
  new AppError({
    status: 429,
    code: "RATE_LIMITED",
    message: "Terlalu banyak percobaan dari perangkat ini. Coba lagi beberapa menit lagi.",
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000))
  });

/**
 * Public: POST /registrations (create), POST /registrations/access (exchange private link for a cookie),
 * GET /registrations/me (own status), DELETE /registrations/me (forget on this device).
 * The participant cookie holds the private token (HttpOnly, SameSite=Strict, Secure in production) and
 * reaches only the registration it belongs to.
 */
export function createRegistrationRouter(options: {
  service: RegistrationService;
  audit: AuditRecorder;
  sessionSecret: string;
  secureCookies: boolean;
  participantSessionDays: number;
  /** Submissions per IP per window (counts every attempt). */
  submitLimiter?: FailureLimiter;
  /** Failed access-link exchanges per IP per window. */
  accessLimiter?: FailureLimiter;
  /** Proof uploads per IP per window (counts every attempt). */
  uploadLimiter?: FailureLimiter;
  /** Private storage, for serving the organizer's QRIS image. */
  storage?: PrivateStorage;
  /** Failed registration-number lookups per IP and per number. */
  lookupIpLimiter?: FailureLimiter;
  lookupRefLimiter?: FailureLimiter;
}) {
  const { service, audit, sessionSecret } = options;
  const cookieName = participantCookieName(options.secureCookies);
  const submitLimiter = options.submitLimiter ?? new FailureLimiter({ maxFailures: 10, windowMs: WINDOW_MS });
  const accessLimiter = options.accessLimiter ?? new FailureLimiter({ maxFailures: 20, windowMs: WINDOW_MS });
  // Two follow screenshots + transfer proof (+ retries) per participant; several may share one campus IP.
  const uploadLimiter = options.uploadLimiter ?? new FailureLimiter({ maxFailures: 30, windowMs: WINDOW_MS });
  const lookupIpLimiter = options.lookupIpLimiter ?? new FailureLimiter({ maxFailures: 10, windowMs: WINDOW_MS });
  const lookupRefLimiter = options.lookupRefLimiter ?? new FailureLimiter({ maxFailures: 5, windowMs: 60 * 60 * 1000 });
  const cookieOptions = (): CookieOptions => ({
    httpOnly: true,
    secure: options.secureCookies,
    sameSite: "strict",
    path: "/",
    maxAge: options.participantSessionDays * 24 * 60 * 60 * 1000
  });
  const router = Router();

  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  router.post("/", (request, _response, next) => {
    const ipHash = hashClientIp(request, sessionSecret);
    const decision = submitLimiter.check(ipHash);
    if (!decision.allowed) return next(rateLimited(decision.retryAfterMs));
    submitLimiter.recordFailure(ipHash);
    next();
  }, validate("body", registrationCreateRequestSchema), async (request, response) => {
    const body = request.body as RegistrationCreateRequest & { email: string };
    const result = await service.create(body);
    if (result.created) {
      await audit.record({
        actorId: null,
        eventType: "REGISTRATION_CREATED",
        entityType: "Registration",
        entityId: result.registrationId,
        ...requestIdOf(request),
        ipHash: hashClientIp(request, sessionSecret),
        newValues: { categoryType: result.view.category.type, amountIdr: result.view.amountIdr, paymentMode: result.view.paymentMode }
      });
    }
    response.cookie(cookieName, result.view.accessToken, cookieOptions());
    response.status(result.created ? 201 : 200).json({ data: result.view });
  });

  router.post("/access", validate("body", registrationAccessRequestSchema), async (request, response) => {
    const ipHash = hashClientIp(request, sessionSecret);
    const decision = accessLimiter.check(ipHash);
    if (!decision.allowed) throw rateLimited(decision.retryAfterMs);
    const { token } = request.body as { token: string };
    const status = await service.statusByToken(token);
    if (!status) {
      accessLimiter.recordFailure(ipHash);
      throw new AppError({ status: 401, code: "ACCESS_INVALID", message: "Tautan status tidak valid atau sudah tidak berlaku." });
    }
    response.cookie(cookieName, token, cookieOptions());
    response.status(200).json({ data: status });
  });

  /** Registration number + email → private cookie (no link needed). Generic error; limited per IP and per number. */
  router.post("/lookup", validate("body", registrationLookupRequestSchema), async (request, response) => {
    const ipHash = hashClientIp(request, sessionSecret);
    const { publicRef, email } = request.body as { publicRef: string; email: string };
    for (const decision of [lookupIpLimiter.check(ipHash), lookupRefLimiter.check(publicRef)]) {
      if (!decision.allowed) throw rateLimited(decision.retryAfterMs);
    }
    const token = await service.lookup(publicRef, email);
    if (!token) {
      lookupIpLimiter.recordFailure(ipHash);
      lookupRefLimiter.recordFailure(publicRef);
      await audit.record({ actorId: null, eventType: "REGISTRATION_LOOKUP_FAILED", entityType: "Registration", ...requestIdOf(request), ipHash });
      throw new AppError({ status: 401, code: "LOOKUP_FAILED", message: "Nomor pendaftaran atau email tidak cocok. Periksa lagi lalu coba ulang." });
    }
    lookupIpLimiter.reset(ipHash);
    response.cookie(cookieName, token, cookieOptions());
    response.status(200).json({ data: await service.statusByToken(token) });
  });

  router.get("/me/ticket", async (request, response) => {
    const token = readCookie(request, cookieName);
    const ticket = token ? await service.ticketByToken(token) : null;
    if (!ticket) throw new AppError({ status: 404, code: "TICKET_NOT_AVAILABLE", message: "Tiket tersedia setelah pembayaran diverifikasi panitia." });
    response.status(200).json({ data: ticket });
  });

  router.get("/me", async (request, response) => {
    const token = readCookie(request, cookieName);
    const status = token ? await service.statusByToken(token) : null;
    if (!status) {
      if (token) response.clearCookie(cookieName, { ...cookieOptions(), maxAge: undefined });
      throw new AppError({ status: 401, code: "NO_ACCESS", message: "Buka tautan status pribadi Anda untuk melihat pendaftaran." });
    }
    response.status(200).json({ data: status });
  });

  router.post(
    "/me/payment-proof",
    (request, _response, next) => {
      const ipHash = hashClientIp(request, sessionSecret);
      const decision = uploadLimiter.check(ipHash);
      if (!decision.allowed) return next(rateLimited(decision.retryAfterMs));
      uploadLimiter.recordFailure(ipHash);
      next();
    },
    // Raw bytes, accepted types only; the service re-checks the real type from the file's magic bytes.
    express.raw({ type: [...PROOF_MIME_TYPES], limit: PROOF_MAX_BYTES }),
    async (request, response) => {
      const token = readCookie(request, cookieName);
      if (!token) throw new AppError({ status: 401, code: "NO_ACCESS", message: "Buka tautan status pribadi Anda untuk mengunggah bukti." });
      const body: unknown = request.body;
      const bytes = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
      const header = request.headers[PROOF_FILENAME_HEADER];
      const result = await service.uploadProof({
        token,
        bytes,
        declaredType: request.headers["content-type"],
        fileName: typeof header === "string" ? header : undefined
      });
      await audit.record({
        actorId: null,
        eventType: "PAYMENT_PROOF_UPLOADED",
        entityType: "Registration",
        entityId: result.registrationId,
        ...requestIdOf(request),
        ipHash: hashClientIp(request, sessionSecret),
        newValues: { version: result.version, sizeBytes: bytes.length }
      });
      response.status(201).json({ data: await service.statusByToken(token) });
    }
  );

  /** Instagram follow screenshot for one required account (replaces the previous one). */
  router.post(
    "/me/follow-proof/:account",
    (request, _response, next) => {
      const ipHash = hashClientIp(request, sessionSecret);
      const decision = uploadLimiter.check(ipHash);
      if (!decision.allowed) return next(rateLimited(decision.retryAfterMs));
      uploadLimiter.recordFailure(ipHash);
      next();
    },
    express.raw({ type: [...FOLLOW_PROOF_MIME_TYPES], limit: PROOF_MAX_BYTES }),
    async (request, response) => {
      const account = followAccountSchema.safeParse(request.params.account);
      if (!account.success) throw new AppError({ status: 404, code: "NOT_FOUND", message: "Akun Instagram tidak dikenal." });
      const token = readCookie(request, cookieName);
      if (!token) throw new AppError({ status: 401, code: "NO_ACCESS", message: "Buka tautan status pribadi Anda untuk mengunggah bukti." });
      const body: unknown = request.body;
      const bytes = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
      const result = await service.uploadFollowProof({ token, account: account.data, bytes, declaredType: request.headers["content-type"] });
      await audit.record({
        actorId: null,
        eventType: "FOLLOW_PROOF_UPLOADED",
        entityType: "Registration",
        entityId: result.registrationId,
        ...requestIdOf(request),
        ipHash: hashClientIp(request, sessionSecret),
        newValues: { account: account.data, replaced: result.replaced, sizeBytes: bytes.length }
      });
      response.status(201).json({ data: await service.statusByToken(token) });
    }
  );

  /** Organizer's static QRIS for the participant's pending payment (private: cookie required). */
  router.get("/me/qris", async (request, response) => {
    const token = readCookie(request, cookieName);
    const qris = token ? await service.qrisForToken(token) : null;
    if (!qris || !options.storage) throw new AppError({ status: 404, code: "QRIS_NOT_AVAILABLE", message: "QRIS tidak tersedia untuk pendaftaran ini." });
    const file = await options.storage.open(qris.storageKey);
    response.setHeader("Content-Type", qris.mimeType);
    response.setHeader("X-Content-Type-Options", "nosniff");
    file.stream.pipe(response);
  });

  router.delete("/me", (_request, response) => {
    response.clearCookie(cookieName, { ...cookieOptions(), maxAge: undefined });
    response.status(204).end();
  });

  return router;
}
