import "dotenv/config";
import { createApp, type AppDependencies } from "./app.js";
import { AuthService } from "./auth/auth-service.js";
import { PrismaAuditRecorder, PrismaAuthRepository } from "./auth/prisma-auth-repository.js";
import { readConfig } from "./config.js";
import { assertDatabaseTarget, assertProductionDatabase, safeLabel } from "./infrastructure/database-target.js";
import { createPrismaClient } from "./infrastructure/prisma.js";
import { PrivateStorage } from "./infrastructure/private-storage.js";
import { TicketCrypto } from "./modules/tickets/ticket-crypto.js";
import { EmailRenderer } from "./modules/email/email-renderer.js";
import { transportFromConfig } from "./modules/email/mail-transport.js";
import { OutboxWorker } from "./modules/email/outbox-worker.js";
import { PrismaEventSettingsRepository } from "./modules/event-settings/event-settings.js";
import { PrismaGuestRepository } from "./modules/guests/guests.js";
import { CheckInService } from "./modules/check-in/check-in.js";
import { ParticipantService } from "./modules/participants/participants.js";
import { ReportService } from "./modules/reports/reports.js";
import { TicketAdminService } from "./modules/tickets/ticket-admin.js";
import { DashboardService } from "./modules/dashboard/dashboard.js";
import { PaymentReviewService } from "./modules/payments/payment-review.js";
import { RegistrationService } from "./modules/registrations/registrations.js";
import { PrismaPaymentModeWriter, PrismaPaymentSettingsReader } from "./modules/payment-settings/payment-settings.js";
import { PrismaStepUpRepository, StepUpService } from "./modules/step-up/step-up.js";

const config = readConfig();
const deps: AppDependencies = {};
let disconnect: (() => Promise<void>) | undefined;
let stopWorker: (() => void) | undefined;

if (config.DATABASE_URL && config.SESSION_SECRET) {
  if (config.NODE_ENV !== "production") {
    // Local development must use an allowlisted dev database (never production or the test DB).
    const target = assertDatabaseTarget(config.DATABASE_URL, "development");
    console.log(`Database: ${safeLabel(config.DATABASE_URL)} (${target.kind}).`);
  } else {
    // Production must use the production database only (never the dev or test database).
    console.log(`Database: ${assertProductionDatabase(config.DATABASE_URL).label} (production).`);
  }
  const db = createPrismaClient(config.DATABASE_URL);
  disconnect = () => db.$disconnect();
  deps.auth = {
    authService: new AuthService({
      repository: new PrismaAuthRepository(db),
      sessionSecret: config.SESSION_SECRET,
      sessionTtlMs: config.ADMIN_SESSION_TTL_HOURS * 60 * 60 * 1000
    }),
    audit: new PrismaAuditRecorder(db),
    sessionSecret: config.SESSION_SECRET
  };
  deps.paymentSettings = new PrismaPaymentSettingsReader(db);
  const storage = new PrivateStorage(config.PRIVATE_UPLOAD_DIR);
  deps.paymentModeWriter = new PrismaPaymentModeWriter(db, () => new Date(), storage);
  deps.paymentStorage = storage;
  deps.eventSettings = new PrismaEventSettingsRepository(db);
  const tickets = TicketCrypto.fromConfig(config);
  deps.guests = new PrismaGuestRepository(db, tickets);
  deps.checkIn = new CheckInService(db, deps.guests);
  deps.participants = new ParticipantService(db, { storage });
  deps.reports = new ReportService(db);
  deps.ticketAdmin = new TicketAdminService(db, tickets);
  deps.dashboard = new DashboardService(db, { eventSettings: deps.eventSettings, participants: deps.participants, tickets: deps.ticketAdmin });
  deps.paymentReview = { service: new PaymentReviewService(db, { holdHours: config.REGISTRATION_HOLD_HOURS, tickets }), storage };
  const registrationService = new RegistrationService({
    db,
    secret: config.SESSION_SECRET,
    holdHours: config.REGISTRATION_HOLD_HOURS,
    storage,
    tickets,
    notifyAdminsOnProof: config.ADMIN_NOTIFY_EMAILS.length > 0
  });
  deps.registrations = {
    service: registrationService,
    storage
  };
  // Email outbox worker (single backend instance on the VPS; rows are claimed atomically anyway).
  const mail = transportFromConfig(config);
  const worker = new OutboxWorker(
    db,
    mail.transport,
    new EmailRenderer(db, {
      siteUrl: config.PUBLIC_SITE_URL ?? config.FRONTEND_ORIGIN,
      accessTokenFor: (key) => registrationService.accessTokenFor(key),
      tickets,
      adminNotifyEmails: config.ADMIN_NOTIFY_EMAILS
    }),
    { log: (message) => console.warn(message) }
  );
  worker.start(config.EMAIL_WORKER_INTERVAL_SECONDS * 1000);
  stopWorker = () => worker.stop();
  console.log(`Email: ${mail.description}.`);
  deps.stepUp = { service: new StepUpService({ repository: new PrismaStepUpRepository(db) }) };
} else if (config.NODE_ENV === "production") {
  throw new Error("DATABASE_URL dan SESSION_SECRET wajib diisi pada production.");
} else {
  console.warn("DATABASE_URL/SESSION_SECRET belum diisi: endpoint admin auth tidak diaktifkan.");
}

const app = createApp(config, deps);

const server = app.listen(config.PORT, "0.0.0.0", (error?: Error) => {
  if (error) throw error;
  console.log(`Backend listening on port ${config.PORT}.`);
});

function shutdown(signal: string) {
  console.log(`${signal} received, closing HTTP server.`);
  stopWorker?.();
  server.close((error) => {
    if (error) {
      console.error("HTTP server shutdown failed.");
      process.exitCode = 1;
    }
    void disconnect?.();
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
