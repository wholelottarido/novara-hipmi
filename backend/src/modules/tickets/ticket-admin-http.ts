import { ticketListQuerySchema, ticketReissueRequestSchema, type AdminRole } from "@hipmi/contracts";
import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { hashClientIp } from "../../auth/admin-auth-http.js";
import type { AuditRecorder } from "../../auth/audit.js";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import type { TicketAdminService } from "./ticket-admin.js";

/** Ticket management is an organizer task; door staff use the scanner. */
const MANAGE_ROLES: AdminRole[] = ["ADMIN", "DEVELOPER"];
const idParams = z.object({ registrationId: z.uuid("ID pendaftaran tidak valid.") });

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

const notFound = () => new AppError({ status: 404, code: "TICKET_NOT_FOUND", message: "Tiket tidak ditemukan untuk acara ini." });
const notIssued = () =>
  new AppError({ status: 409, code: "TICKET_NOT_ISSUED", message: "Tiket belum terbit atau sudah dibatalkan, jadi tidak bisa diproses." });

export function createTicketAdminRouter(options: {
  service: TicketAdminService;
  audit: AuditRecorder;
  sessionSecret: string;
  requireAdmin: (...roles: AdminRole[]) => RequestHandler;
}) {
  const { service, audit, sessionSecret, requireAdmin } = options;
  const router = Router();

  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  router.get("/", requireAdmin(...MANAGE_ROLES), async (request, response) => {
    const parsed = ticketListQuerySchema.safeParse(request.query);
    if (!parsed.success) throw parsed.error;
    const view = await service.list(parsed.data);
    if (!view) throw new AppError({ status: 404, code: "EVENT_NOT_CONFIGURED", message: "Acara belum dibuat." });
    response.status(200).json({ data: view });
  });

  router.post("/:registrationId/resend", requireAdmin(...MANAGE_ROLES), validate("params", idParams), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { registrationId } = request.params as { registrationId: string };
    const result = await service.resend(registrationId);
    if (result.kind === "not-found") throw notFound();
    if (result.kind === "no-ticket") throw notIssued();
    if (result.kind === "queued") {
      await audit.record({
        actorId: session.admin.id,
        eventType: "TICKET_RESEND_QUEUED",
        entityType: "Registration",
        entityId: registrationId,
        ...requestIdOf(request),
        ipHash: hashClientIp(request, sessionSecret)
      });
    }
    response.status(result.kind === "queued" ? 202 : 200).json({ data: { queued: result.kind === "queued" } });
  });

  router.post(
    "/:registrationId/reissue",
    requireAdmin(...MANAGE_ROLES),
    validate("params", idParams),
    validate("body", ticketReissueRequestSchema),
    async (request, response) => {
      const session = request.adminSession as StoredAdminSession;
      const { registrationId } = request.params as { registrationId: string };
      const { reason } = request.body as { reason: string };
      const result = await service.reissue(registrationId);
      if (result.kind === "not-found") throw notFound();
      if (result.kind === "no-ticket") throw notIssued();
      if (result.kind === "checked-in") {
        throw new AppError({ status: 409, code: "TICKET_CHECKED_IN", message: "Peserta sudah check-in dengan tiket ini; QR tidak perlu diterbitkan ulang." });
      }
      await audit.record({
        actorId: session.admin.id,
        eventType: "TICKET_REISSUED",
        entityType: "Registration",
        entityId: registrationId,
        reason,
        ...requestIdOf(request),
        ipHash: hashClientIp(request, sessionSecret)
      });
      response.status(200).json({ data: { publicRef: result.publicRef } });
    }
  );

  return router;
}
