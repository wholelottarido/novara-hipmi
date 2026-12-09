import { participantCancelRequestSchema, participantDeleteRequestSchema, participantListQuerySchema, type AdminRole } from "@hipmi/contracts";
import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { hashClientIp } from "../../auth/admin-auth-http.js";
import type { AuditRecorder } from "../../auth/audit.js";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import type { ParticipantService } from "./participants.js";

/** Participant data (names, emails, payments) is for organizers only; door staff use the scanner. */
const MANAGE_ROLES: AdminRole[] = ["ADMIN", "DEVELOPER"];
const idParams = z.object({ id: z.uuid("ID peserta tidak valid.") });

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

const notFound = () => new AppError({ status: 404, code: "PARTICIPANT_NOT_FOUND", message: "Peserta tidak ditemukan untuk acara ini." });

export function createParticipantRouter(options: {
  service: ParticipantService;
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
    const parsed = participantListQuerySchema.safeParse(request.query);
    if (!parsed.success) throw parsed.error;
    const view = await service.list(parsed.data);
    if (!view) throw new AppError({ status: 404, code: "EVENT_NOT_CONFIGURED", message: "Acara belum dibuat." });
    response.status(200).json({ data: view });
  });

  router.get("/:id", requireAdmin(...MANAGE_ROLES), validate("params", idParams), async (request, response) => {
    const { id } = request.params as { id: string };
    const view = await service.detail(id);
    if (!view) throw notFound();
    response.status(200).json({ data: view });
  });

  router.post("/:id/resend-ticket", requireAdmin(...MANAGE_ROLES), validate("params", idParams), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { id } = request.params as { id: string };
    const result = await service.resendTicket(id);
    if (result.kind === "not-found") throw notFound();
    if (result.kind === "no-ticket") {
      throw new AppError({ status: 409, code: "TICKET_NOT_ISSUED", message: "Tiket belum terbit atau sudah dibatalkan, jadi tidak bisa dikirim ulang." });
    }
    if (result.kind === "queued") {
      await audit.record({
        actorId: session.admin.id,
        eventType: "TICKET_RESEND_QUEUED",
        entityType: "Registration",
        entityId: id,
        ...requestIdOf(request),
        ipHash: hashClientIp(request, sessionSecret)
      });
    }
    response.status(result.kind === "queued" ? 202 : 200).json({ data: { queued: result.kind === "queued" } });
  });

  router.post(
    "/:id/cancel",
    requireAdmin(...MANAGE_ROLES),
    validate("params", idParams),
    validate("body", participantCancelRequestSchema),
    async (request, response) => {
      const session = request.adminSession as StoredAdminSession;
      const { id } = request.params as { id: string };
      const { reason } = request.body as { reason: string };
      const result = await service.cancel({ id, reason, adminId: session.admin.id, ipHash: hashClientIp(request, sessionSecret), ...requestIdOf(request) });
      if (result.kind === "not-found") throw notFound();
      if (result.kind === "blocked") throw new AppError({ status: 409, code: result.code, message: result.message });
      response.status(200).json({ data: { publicRef: result.publicRef, refundToHandle: result.wasPaid } });
    }
  );

  router.post(
    "/:id/delete",
    requireAdmin(...MANAGE_ROLES),
    validate("params", idParams),
    validate("body", participantDeleteRequestSchema),
    async (request, response) => {
      const session = request.adminSession as StoredAdminSession;
      const { id } = request.params as { id: string };
      const { reason } = request.body as { reason: string };
      const result = await service.remove({ id, reason, adminId: session.admin.id, ipHash: hashClientIp(request, sessionSecret), ...requestIdOf(request) });
      if (result.kind === "not-found") throw notFound();
      if (result.kind === "blocked") throw new AppError({ status: 409, code: result.code, message: result.message });
      response.status(200).json({ data: { publicRef: result.publicRef } });
    }
  );

  return router;
}
