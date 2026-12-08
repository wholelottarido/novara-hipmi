import { stepUpRequestSchema, type AdminRole, type StepUpScope } from "@hipmi/contracts";
import { Router, type Request, type RequestHandler } from "express";
import type { AuditRecorder } from "../../auth/audit.js";
import { hashClientIp } from "../../auth/admin-auth-http.js";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { FailureLimiter } from "../../auth/rate-limiter.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import type { StepUpService } from "./step-up.js";

const WINDOW_MS = 15 * 60 * 1000;

export interface StepUpHttpOptions {
  service: StepUpService;
  audit: AuditRecorder;
  sessionSecret: string;
  /** Scopes this router may issue grants for (the client names one per request). */
  scopes: StepUpScope[];
  requireAdmin: (...roles: AdminRole[]) => RequestHandler;
  /** Failed re-auth attempts per account per window. */
  accountLimiter?: FailureLimiter;
  /** Failed re-auth attempts per IP per window. */
  ipLimiter?: FailureLimiter;
}

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

/**
 * POST <mount>/reauth — DEVELOPER session + CSRF (enforced by requireAdmin) + developer password.
 * Returns a short-lived single-use grant token for `scope`.
 */
export function createStepUpRouter(options: StepUpHttpOptions) {
  const { service, audit, sessionSecret, scopes } = options;
  const accountLimiter = options.accountLimiter ?? new FailureLimiter({ maxFailures: 5, windowMs: WINDOW_MS });
  const ipLimiter = options.ipLimiter ?? new FailureLimiter({ maxFailures: 20, windowMs: WINDOW_MS });
  const router = Router();

  router.post("/reauth", options.requireAdmin("DEVELOPER"), validate("body", stepUpRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const adminId = session.admin.id;
    const { password, scope } = request.body as { password: string; scope: StepUpScope };
    if (!scopes.includes(scope)) {
      throw new AppError({ status: 422, code: "VALIDATION_ERROR", message: "Jenis konfirmasi tidak dikenal.", fieldErrors: { scope: ["Tidak didukung."] } });
    }
    const ipHash = hashClientIp(request, sessionSecret);
    const base = { actorId: adminId, entityType: "StepUpGrant", ...requestIdOf(request), ipHash };
    response.setHeader("Cache-Control", "no-store");

    for (const decision of [ipLimiter.check(ipHash), accountLimiter.check(adminId)]) {
      if (!decision.allowed) {
        await audit.record({ ...base, eventType: "STEP_UP_RATE_LIMITED", newValues: { scope } });
        throw new AppError({
          status: 429,
          code: "RATE_LIMITED",
          message: "Terlalu banyak percobaan password developer. Coba lagi nanti.",
          retryAfterSeconds: Math.max(1, Math.ceil(decision.retryAfterMs / 1000))
        });
      }
    }

    let grant;
    try {
      grant = await service.reauthenticate({ adminId, password, scope, ipHash });
    } catch (error) {
      if (error instanceof AppError && error.code === "REAUTH_INVALID") {
        ipLimiter.recordFailure(ipHash);
        accountLimiter.recordFailure(adminId);
        await audit.record({ ...base, eventType: "STEP_UP_FAILED", newValues: { scope } });
      }
      throw error;
    }

    accountLimiter.reset(adminId);
    await audit.record({ ...base, eventType: "STEP_UP_GRANTED", newValues: { scope, expiresAt: grant.expiresAt.toISOString() } });
    response.status(200).json({ data: { grantToken: grant.grantToken, scope: grant.scope, expiresAt: grant.expiresAt.toISOString() } });
  });

  return router;
}
