import { createHmac } from "node:crypto";
import { adminLoginRequestSchema, type AdminRole } from "@hipmi/contracts";
import { Router, type CookieOptions, type Request, type RequestHandler } from "express";
import { AppError } from "../http/app-error.js";
import { validate } from "../http/validate.js";
import type { AuditRecorder } from "./audit.js";
import type { AuthService, StoredAdminSession } from "./auth-service.js";
import { FailureLimiter } from "./rate-limiter.js";

declare module "express-serve-static-core" {
  interface Request {
    adminSession?: StoredAdminSession;
    adminSessionToken?: string;
  }
}

export interface AdminAuthHttpOptions {
  authService: AuthService;
  audit: AuditRecorder;
  sessionSecret: string;
  frontendOrigin: string;
  secureCookies: boolean;
  /** Failed logins allowed per email+IP per window. */
  accountLimiter?: FailureLimiter;
  /** Failed logins allowed per IP per window (credential stuffing guard). */
  ipLimiter?: FailureLimiter;
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export function adminCookieName(secure: boolean): string {
  // __Host- prefix requires Secure, so only use it over HTTPS (production).
  return secure ? "__Host-hipmi_admin" : "hipmi_admin";
}

export function hashClientIp(request: Request, secret: string): string {
  return createHmac("sha256", secret)
    .update(`ip:${request.ip ?? "unknown"}`, "utf8")
    .digest("hex")
    .slice(0, 32);
}

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) {
      const value = part.slice(separator + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function rateLimited(retryAfterMs: number): AppError {
  return new AppError({
    status: 429,
    code: "RATE_LIMITED",
    message: "Terlalu banyak percobaan. Silakan coba lagi nanti.",
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000))
  });
}

/**
 * Rejects state-changing requests whose Origin/Referer is not the frontend origin.
 * Browsers always send Origin on cross-site POST, so a mismatch is a CSRF attempt.
 */
export function originGuard(frontendOrigin: string): RequestHandler {
  const allowed = new URL(frontendOrigin).origin;
  return (request, _response, next) => {
    if (!UNSAFE_METHODS.has(request.method)) return next();
    const origin = request.headers.origin;
    const referer = request.headers.referer;
    let source: string | undefined = origin;
    if (!source && referer) {
      try {
        source = new URL(referer).origin;
      } catch {
        source = "invalid";
      }
    }
    if (source && source !== allowed) {
      next(new AppError({ status: 403, code: "ORIGIN_REJECTED", message: "Asal permintaan tidak diizinkan." }));
      return;
    }
    next();
  };
}

export function createAdminAuth(options: AdminAuthHttpOptions) {
  const { authService, audit, sessionSecret, secureCookies } = options;
  const cookieName = adminCookieName(secureCookies);
  const accountLimiter =
    options.accountLimiter ?? new FailureLimiter({ maxFailures: 5, windowMs: LOGIN_WINDOW_MS });
  const ipLimiter = options.ipLimiter ?? new FailureLimiter({ maxFailures: 30, windowMs: LOGIN_WINDOW_MS });

  const cookieOptions = (expires?: Date): CookieOptions => ({
    httpOnly: true,
    secure: secureCookies,
    sameSite: "strict",
    path: "/",
    ...(expires ? { expires } : {})
  });

  /** Loads the admin session from the cookie when present; never throws for missing cookies. */
  const loadSession: RequestHandler = async (request, response, next) => {
    const token = readCookie(request, cookieName);
    if (!token) return next();
    try {
      request.adminSession = await authService.authenticate(token);
      request.adminSessionToken = token;
    } catch (error) {
      if (error instanceof AppError && error.code === "SESSION_INVALID") {
        response.clearCookie(cookieName, cookieOptions());
        return next();
      }
      return next(error);
    }
    next();
  };

  /** Requires an authenticated admin with one of the roles, plus a CSRF token on unsafe methods. */
  function requireAdmin(...roles: AdminRole[]): RequestHandler {
    return (request, _response, next) => {
      const session = request.adminSession;
      if (!session) {
        next(new AppError({ status: 401, code: "UNAUTHENTICATED", message: "Silakan login terlebih dahulu." }));
        return;
      }
      if (roles.length > 0 && !roles.includes(session.admin.role)) {
        void audit
          .record({
            actorId: session.admin.id,
            eventType: "AUTHZ_DENIED",
            entityType: "Route",
            entityId: `${request.method} ${request.baseUrl}${request.path}`.slice(0, 200),
            ...requestIdOf(request),
            ipHash: hashClientIp(request, sessionSecret)
          })
          .catch((error: unknown) => request.log.error({ err: error }, "audit write failed"));
        next(new AppError({ status: 403, code: "FORBIDDEN", message: "Anda tidak memiliki akses ke fitur ini." }));
        return;
      }
      if (UNSAFE_METHODS.has(request.method)) {
        const csrf = request.headers["x-csrf-token"];
        if (typeof csrf !== "string" || !authService.verifyCsrf(session.id, csrf)) {
          next(new AppError({ status: 403, code: "CSRF_INVALID", message: "Token keamanan tidak valid. Muat ulang halaman." }));
          return;
        }
      }
      next();
    };
  }

  const router = Router();

  router.post("/login", validate("body", adminLoginRequestSchema), async (request, response) => {
    const { email, password } = request.body as { email: string; password: string };
    const ipHash = hashClientIp(request, sessionSecret);
    const normalizedEmail = email.trim().toLowerCase();
    const accountKey = `${normalizedEmail}|${ipHash}`;
    const { requestId } = requestIdOf(request);

    for (const decision of [ipLimiter.check(ipHash), accountLimiter.check(accountKey)]) {
      if (!decision.allowed) {
        await audit.record({
          actorId: null,
          eventType: "ADMIN_LOGIN_RATE_LIMITED",
          entityType: "AdminAuth",
          ...(requestId ? { requestId } : {}),
          ipHash
        });
        throw rateLimited(decision.retryAfterMs);
      }
    }

    const userAgent = request.headers["user-agent"]?.slice(0, 300);
    let result;
    try {
      result = await authService.login({ email: normalizedEmail, password, ipHash, ...(userAgent ? { userAgent } : {}) });
    } catch (error) {
      if (error instanceof AppError && error.code === "INVALID_CREDENTIALS") {
        ipLimiter.recordFailure(ipHash);
        accountLimiter.recordFailure(accountKey);
        await audit.record({
          actorId: null,
          eventType: "ADMIN_LOGIN_FAILED",
          entityType: "AdminAuth",
          ...(requestId ? { requestId } : {}),
          ipHash
        });
      }
      throw error;
    }

    accountLimiter.reset(accountKey);
    await audit.record({
      actorId: result.admin.id,
      eventType: "ADMIN_LOGIN_SUCCEEDED",
      entityType: "AdminUser",
      entityId: result.admin.id,
      newValues: { sessionRole: result.admin.role, accountRole: result.accountRole },
      ...(requestId ? { requestId } : {}),
      ipHash
    });

    response.setHeader("Cache-Control", "no-store");
    response.cookie(cookieName, result.token, cookieOptions(result.expiresAt));
    response.status(200).json({
      data: { admin: result.admin, csrfToken: result.csrfToken, expiresAt: result.expiresAt.toISOString() }
    });
  });

  router.get("/session", requireAdmin(), (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    response.setHeader("Cache-Control", "no-store");
    response.status(200).json({
      data: {
        admin: { id: session.admin.id, email: session.admin.email, role: session.admin.role },
        csrfToken: authService.csrfTokenFor(session.id),
        expiresAt: session.expiresAt.toISOString()
      }
    });
  });

  router.post("/logout", requireAdmin(), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    await authService.logout(request.adminSessionToken as string);
    await audit.record({
      actorId: session.admin.id,
      eventType: "ADMIN_LOGOUT",
      entityType: "AdminSession",
      entityId: session.id,
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret)
    });
    response.clearCookie(cookieName, cookieOptions());
    response.setHeader("Cache-Control", "no-store");
    response.status(204).end();
  });

  return { router, loadSession, requireAdmin };
}
