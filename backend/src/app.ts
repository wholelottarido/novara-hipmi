import crypto from "node:crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { createAdminAuth, originGuard } from "./auth/admin-auth-http.js";
import type { AuditRecorder } from "./auth/audit.js";
import type { AuthService } from "./auth/auth-service.js";
import type { AppConfig } from "./config.js";
import { createPaymentSettingsRouter, type PaymentModeWriter, type PaymentSettingsReader } from "./modules/payment-settings/payment-settings.js";
import { createEventSettingsRouter, createPublicEventRouter } from "./modules/event-settings/event-settings-http.js";
import type { EventSettingsRepository } from "./modules/event-settings/event-settings.js";
import { createGuestRouter } from "./modules/guests/guests-http.js";
import { createCheckInRouter } from "./modules/check-in/check-in-http.js";
import type { CheckInService } from "./modules/check-in/check-in.js";
import { createParticipantRouter } from "./modules/participants/participants-http.js";
import type { ParticipantService } from "./modules/participants/participants.js";
import { createReportRouter } from "./modules/reports/reports-http.js";
import type { ReportService } from "./modules/reports/reports.js";
import { createDashboardRouter } from "./modules/dashboard/dashboard-http.js";
import type { DashboardService } from "./modules/dashboard/dashboard.js";
import { createTicketAdminRouter } from "./modules/tickets/ticket-admin-http.js";
import type { TicketAdminService } from "./modules/tickets/ticket-admin.js";
import { createPaymentReviewRouter } from "./modules/payments/payment-review-http.js";
import type { PaymentReviewService } from "./modules/payments/payment-review.js";
import type { PrivateStorage } from "./infrastructure/private-storage.js";
import { createRegistrationRouter } from "./modules/registrations/registrations-http.js";
import type { RegistrationService } from "./modules/registrations/registrations.js";
import type { FailureLimiter } from "./auth/rate-limiter.js";
import type { GuestRepository } from "./modules/guests/guests.js";
import { BANK_SCOPE, PAYMENT_MODE_SCOPE, type StepUpService } from "./modules/step-up/step-up.js";
import { createStepUpRouter, type StepUpHttpOptions } from "./modules/step-up/step-up-http.js";
import { errorHandler, notFoundHandler } from "./http/error-handler.js";

export interface AppDependencies {
  auth?: { authService: AuthService; audit: AuditRecorder; sessionSecret: string };
  paymentSettings?: PaymentSettingsReader;
  /** Developer payment mode change (F10-T02). Requires `stepUp` for grants to exist. */
  paymentModeWriter?: PaymentModeWriter;
  /** Private storage for the developer QRIS preview. */
  paymentStorage?: PrivateStorage;
  /** Manual payment verification queue (F06-T03/T04). */
  paymentReview?: { service: PaymentReviewService; storage: PrivateStorage };
  /** Guest list (F09-T02). */
  guests?: GuestRepository;
  /** Door scanner check-in (F09-T01). */
  checkIn?: CheckInService;
  /** Participant list/detail/resend (F08-T02). */
  participants?: ParticipantService;
  /** Berita acara, keuangan, daftar hadir, benefit & tamu (OWN-1208-2). */
  reports?: ReportService;
  /** Ticket delivery status, resend, reissue. */
  ticketAdmin?: TicketAdminService;
  /** /admin overview (F08-T01). */
  dashboard?: DashboardService;
  /** Event/category settings (F08-T03) and the public event view (F05-T01). */
  eventSettings?: EventSettingsRepository;
  /** Public registration + private participant access (F05-T02/T03/T04). Needs `auth` for audit/secret. */
  registrations?: { service: RegistrationService; submitLimiter?: FailureLimiter; accessLimiter?: FailureLimiter; uploadLimiter?: FailureLimiter; storage?: PrivateStorage };
  /** Developer step-up re-auth (F10-T01). Limiters are injectable for tests. */
  stepUp?: { service: StepUpService } & Pick<StepUpHttpOptions, "accountLimiter" | "ipLimiter">;
}

export function createApp(config: AppConfig, deps: AppDependencies = {}) {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY_HOPS);
  app.use(
    pinoHttp({
      genReqId: (request, response) => {
        const requestId = request.headers["x-request-id"]?.toString() ?? crypto.randomUUID();
        response.setHeader("x-request-id", requestId);
        return requestId;
      },
      redact: ["req.headers.cookie", "req.headers.authorization"]
    })
  );
  app.use(helmet());
  app.use(
    cors({
      origin: config.FRONTEND_ORIGIN,
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"]
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use("/api/v1", originGuard(config.FRONTEND_ORIGIN));

  app.get("/api/v1/health", (_request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.status(200).json({ data: { status: "ok" } });
  });

  if (deps.eventSettings) {
    app.use("/api/v1/public/event", createPublicEventRouter({ repository: deps.eventSettings }));
  }

  if (deps.registrations && deps.auth) {
    app.use(
      "/api/v1/registrations",
      createRegistrationRouter({
        ...deps.registrations,
        audit: deps.auth.audit,
        sessionSecret: deps.auth.sessionSecret,
        secureCookies: config.NODE_ENV === "production",
        participantSessionDays: config.PARTICIPANT_SESSION_DAYS
      })
    );
  }

  if (deps.auth) {
    const adminAuth = createAdminAuth({
      ...deps.auth,
      frontendOrigin: config.FRONTEND_ORIGIN,
      secureCookies: config.NODE_ENV === "production"
    });
    app.use("/api/v1/admin", adminAuth.loadSession);
    app.use("/api/v1/admin/auth", adminAuth.router);
    if (deps.eventSettings) {
      app.use(
        "/api/v1/admin/event-settings",
        createEventSettingsRouter({ repository: deps.eventSettings, audit: deps.auth.audit, sessionSecret: deps.auth.sessionSecret, requireAdmin: adminAuth.requireAdmin })
      );
    }
    if (deps.paymentReview) {
      app.use(
        "/api/v1/admin/payments",
        createPaymentReviewRouter({ ...deps.paymentReview, audit: deps.auth.audit, sessionSecret: deps.auth.sessionSecret, requireAdmin: adminAuth.requireAdmin })
      );
    }
    if (deps.guests) {
      app.use(
        "/api/v1/admin/guests",
        createGuestRouter({ repository: deps.guests, audit: deps.auth.audit, sessionSecret: deps.auth.sessionSecret, requireAdmin: adminAuth.requireAdmin })
      );
    }
    if (deps.checkIn) {
      app.use(
        "/api/v1/admin/check-in",
        createCheckInRouter({ service: deps.checkIn, audit: deps.auth.audit, sessionSecret: deps.auth.sessionSecret, requireAdmin: adminAuth.requireAdmin })
      );
    }
    if (deps.participants) {
      app.use(
        "/api/v1/admin/participants",
        createParticipantRouter({ service: deps.participants, audit: deps.auth.audit, sessionSecret: deps.auth.sessionSecret, requireAdmin: adminAuth.requireAdmin })
      );
    }
    if (deps.reports) {
      app.use(
        "/api/v1/admin/reports",
        createReportRouter({ service: deps.reports, audit: deps.auth.audit, sessionSecret: deps.auth.sessionSecret, requireAdmin: adminAuth.requireAdmin })
      );
    }
    if (deps.dashboard) {
      app.use("/api/v1/admin/dashboard", createDashboardRouter({ service: deps.dashboard, requireAdmin: adminAuth.requireAdmin }));
    }
    if (deps.ticketAdmin) {
      app.use(
        "/api/v1/admin/tickets",
        createTicketAdminRouter({ service: deps.ticketAdmin, audit: deps.auth.audit, sessionSecret: deps.auth.sessionSecret, requireAdmin: adminAuth.requireAdmin })
      );
    }
    if (deps.stepUp) {
      app.use(
        "/api/v1/admin/settings/payment",
        createStepUpRouter({
          ...deps.stepUp,
          audit: deps.auth.audit,
          sessionSecret: deps.auth.sessionSecret,
          scopes: [PAYMENT_MODE_SCOPE, BANK_SCOPE],
          requireAdmin: adminAuth.requireAdmin
        })
      );
    }
    if (deps.paymentSettings) {
      app.use(
        "/api/v1/admin/settings/payment",
        createPaymentSettingsRouter({
          reader: deps.paymentSettings,
          ...(deps.paymentModeWriter ? { writer: deps.paymentModeWriter } : {}),
          ...(deps.paymentStorage ? { storage: deps.paymentStorage } : {}),
          audit: deps.auth.audit,
          sessionSecret: deps.auth.sessionSecret,
          requireAdmin: adminAuth.requireAdmin
        })
      );
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
