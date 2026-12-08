import {
  categoryUpdateRequestSchema,
  eventExtrasUpdateRequestSchema,
  eventScheduleUpdateRequestSchema,
  eventStatusUpdateRequestSchema,
  type AdminRole,
  type CategoryUpdateRequest,
  type EventExtrasUpdateRequest,
  type EventScheduleUpdateRequest,
  type EventStatusUpdateRequest
} from "@hipmi/contracts";
import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { hashClientIp } from "../../auth/admin-auth-http.js";
import type { AuditRecorder } from "../../auth/audit.js";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import { toPublicView, type EventSettingsRepository } from "./event-settings.js";

/** Organizer roles that may change prices, quotas and registration status. */
const MANAGE_ROLES: AdminRole[] = ["ADMIN", "DEVELOPER"];
const idParams = z.object({ id: z.uuid("ID kategori tidak valid.") });

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

/** GET /api/v1/public/event — landing cards. Unpublished events expose nothing but `published: false`. */
export function createPublicEventRouter(options: { repository: EventSettingsRepository; now?: () => Date }) {
  const now = options.now ?? (() => new Date());
  const router = Router();
  router.get("/", async (_request, response) => {
    const view = toPublicView(await options.repository.read(now()));
    // Short shared cache: availability changes as people register.
    response.setHeader("Cache-Control", "public, max-age=15");
    response.status(200).json({ data: view });
  });
  return router;
}

/** /api/v1/admin/event-settings — ADMIN/DEVELOPER only, every change audited with old/new values. */
export function createEventSettingsRouter(options: {
  repository: EventSettingsRepository;
  audit: AuditRecorder;
  sessionSecret: string;
  requireAdmin: (...roles: AdminRole[]) => RequestHandler;
  now?: () => Date;
}) {
  const { repository, audit, sessionSecret, requireAdmin } = options;
  const now = options.now ?? (() => new Date());
  const router = Router();

  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  router.get("/", requireAdmin(...MANAGE_ROLES), async (_request, response) => {
    const view = await repository.read(now());
    if (!view) throw new AppError({ status: 404, code: "EVENT_NOT_CONFIGURED", message: "Acara belum dibuat." });
    response.status(200).json({ data: view });
  });

  router.patch("/event", requireAdmin(...MANAGE_ROLES), validate("body", eventStatusUpdateRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const body = request.body as EventStatusUpdateRequest;
    const result = await repository.updateEventStatus({ ...body, now: now() });
    await audit.record({
      actorId: session.admin.id,
      eventType: "EVENT_STATUS_CHANGED",
      entityType: "Event",
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret),
      oldValues: { status: result.from },
      newValues: { status: result.to }
    });
    response.status(200).json({ data: await repository.read(now()) });
  });

  // Date/time/venue (placeholder until `confirmed`), technical meeting.
  router.patch("/schedule", requireAdmin(...MANAGE_ROLES), validate("body", eventScheduleUpdateRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const body = request.body as EventScheduleUpdateRequest;
    const { before, after } = await repository.updateEventSchedule({ ...body, now: now() });
    await audit.record({
      actorId: session.admin.id,
      eventType: "EVENT_SCHEDULE_UPDATED",
      entityType: "Event",
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret),
      oldValues: { ...before },
      newValues: { ...after }
    });
    response.status(200).json({ data: await repository.read(now()) });
  });

  // Shared benefits (both categories) + Mini Tournament prize pool.
  router.patch("/extras", requireAdmin(...MANAGE_ROLES), validate("body", eventExtrasUpdateRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const body = request.body as EventExtrasUpdateRequest;
    const { before, after } = await repository.updateEventExtras({ ...body, now: now() });
    await audit.record({
      actorId: session.admin.id,
      eventType: "EVENT_EXTRAS_UPDATED",
      entityType: "Event",
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret),
      oldValues: { ...before },
      newValues: { ...after }
    });
    response.status(200).json({ data: await repository.read(now()) });
  });

  router.patch(
    "/categories/:id",
    requireAdmin(...MANAGE_ROLES),
    validate("params", idParams),
    validate("body", categoryUpdateRequestSchema),
    async (request, response) => {
      const session = request.adminSession as StoredAdminSession;
      const { id } = request.params as { id: string };
      const body = request.body as CategoryUpdateRequest;
      const { before, after } = await repository.updateCategory({ ...body, categoryId: id, now: now() });
      const pick = (view: typeof before) => ({
        title: view.title,
        description: view.description,
        priceIdr: view.priceIdr,
        memberPriceIdr: view.memberPriceIdr,
        quota: view.quota,
        teamSize: view.teamSize,
        active: view.active
      });
      await audit.record({
        actorId: session.admin.id,
        eventType: "CATEGORY_UPDATED",
        entityType: "Category",
        entityId: id,
        ...requestIdOf(request),
        ipHash: hashClientIp(request, sessionSecret),
        oldValues: pick(before),
        newValues: pick(after)
      });
      response.status(200).json({ data: after });
    }
  );

  return router;
}
