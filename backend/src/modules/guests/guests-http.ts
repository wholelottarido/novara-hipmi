import {
  guestCheckInRequestSchema,
  guestCreateRequestSchema,
  guestInviteRequestSchema,
  guestListQuerySchema,
  type AdminRole
} from "@hipmi/contracts";
import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { hashClientIp } from "../../auth/admin-auth-http.js";
import type { AuditRecorder } from "../../auth/audit.js";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import type { GuestRepository, NewGuest } from "./guests.js";

/** Committee roles that run the door. Creating guests is limited to ADMIN/DEVELOPER. */
const DOOR_ROLES: AdminRole[] = ["ADMIN", "DEVELOPER", "SCANNER"];
const MANAGE_ROLES: AdminRole[] = ["ADMIN", "DEVELOPER"];

const idParams = z.object({ id: z.uuid("ID tamu tidak valid.") });

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

const noEvent = () =>
  new AppError({ status: 404, code: "EVENT_NOT_CONFIGURED", message: "Acara belum dibuat. Guest list belum bisa digunakan." });

export function createGuestRouter(options: {
  repository: GuestRepository;
  audit: AuditRecorder;
  sessionSecret: string;
  requireAdmin: (...roles: AdminRole[]) => RequestHandler;
}) {
  const { repository, audit, sessionSecret, requireAdmin } = options;
  const router = Router();

  router.use((_request, response, next) => {
    // Guest data is personal: never cache.
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  router.get("/", requireAdmin(...DOOR_ROLES), async (request, response) => {
    const parsed = guestListQuerySchema.safeParse(request.query);
    if (!parsed.success) throw parsed.error;
    const view = await repository.list(parsed.data);
    if (!view) throw noEvent();
    response.status(200).json({ data: view });
  });

  router.post("/", requireAdmin(...MANAGE_ROLES), validate("body", guestCreateRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const result = await repository.create(request.body as NewGuest);
    if (result.kind === "no-event") throw noEvent();
    if (result.kind === "duplicate-ref") {
      throw new AppError({
        status: 409,
        code: "INVITATION_REF_TAKEN",
        message: "Kode undangan sudah dipakai tamu lain.",
        fieldErrors: { invitationRef: ["Kode undangan sudah dipakai tamu lain."] }
      });
    }
    await audit.record({
      actorId: session.admin.id,
      eventType: "GUEST_CREATED",
      entityType: "Guest",
      entityId: result.guest.id,
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret)
    });
    response.status(201).json({ data: result.guest });
  });

  router.post(
    "/:id/check-in",
    requireAdmin(...DOOR_ROLES),
    validate("params", idParams),
    validate("body", guestCheckInRequestSchema),
    async (request, response) => {
      const session = request.adminSession as StoredAdminSession;
      const { id } = request.params as { id: string };
      const { identityNote } = request.body as { identityNote: string };
      const result = await repository.checkIn({ guestId: id, adminId: session.admin.id, identityNote });
      if (result.kind === "not-found") {
        throw new AppError({ status: 404, code: "GUEST_NOT_FOUND", message: "Tamu tidak ditemukan di guest list acara ini." });
      }
      const base = { actorId: session.admin.id, entityType: "Guest", entityId: id, ...requestIdOf(request), ipHash: hashClientIp(request, sessionSecret) };
      if (result.kind === "already") {
        await audit.record({ ...base, eventType: "GUEST_CHECK_IN_DUPLICATE" });
        // 409 with the existing attendance so the door can show when and by whom.
        response.status(409).json({
          error: {
            code: "ALREADY_CHECKED_IN",
            message: "Tamu ini sudah check-in sebelumnya.",
            requestId: requestIdOf(request).requestId ?? ""
          },
          data: result.guest
        });
        return;
      }
      await audit.record({ ...base, eventType: "GUEST_CHECKED_IN" });
      response.status(201).json({ data: result.guest });
    }
  );

  router.post("/:id/invite", requireAdmin(...MANAGE_ROLES), validate("params", idParams), validate("body", guestInviteRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { id } = request.params as { id: string };
    const { email } = request.body as { email?: string };
    const result = await repository.invite(id, email);
    if (result.kind === "not-found") throw new AppError({ status: 404, code: "GUEST_NOT_FOUND", message: "Tamu tidak ditemukan di guest list acara ini." });
    if (result.kind === "checked-in") throw new AppError({ status: 409, code: "GUEST_CHECKED_IN", message: "Tamu ini sudah hadir; undangan tidak perlu dikirim lagi." });
    if (result.kind === "no-email") {
      throw new AppError({ status: 422, code: "VALIDATION_ERROR", message: "Isi email tamu untuk mengirim undangan.", fieldErrors: { email: ["Isi email tamu."] } });
    }
    if (result.kind === "queued") {
      await audit.record({
        actorId: session.admin.id,
        eventType: "GUEST_INVITATION_QUEUED",
        entityType: "Guest",
        entityId: id,
        ...requestIdOf(request),
        ipHash: hashClientIp(request, sessionSecret),
        newValues: { qrRotated: result.rotated }
      });
    }
    response.status(result.kind === "queued" ? 202 : 200).json({ data: { guest: result.guest, queued: result.kind === "queued" } });
  });

  router.delete("/:id", requireAdmin(...MANAGE_ROLES), validate("params", idParams), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { id } = request.params as { id: string };
    const result = await repository.remove(id);
    if (result.kind === "not-found") {
      throw new AppError({ status: 404, code: "GUEST_NOT_FOUND", message: "Tamu tidak ditemukan di guest list acara ini." });
    }
    if (result.kind === "blocked") {
      throw new AppError({
        status: 409,
        code: "GUEST_HAS_RECORDS",
        message: "Tamu ini punya catatan lain (mis. pengambilan benefit), jadi tidak bisa dihapus."
      });
    }
    await audit.record({
      actorId: session.admin.id,
      eventType: "GUEST_DELETED",
      entityType: "Guest",
      entityId: id,
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret),
      // No name: guest names are personal data. A removed check-in stays traceable here.
      oldValues: {
        invitationRef: result.guest.invitationRef,
        checkedInAt: result.guest.checkIn?.at ?? null,
        checkedInBy: result.guest.checkIn?.by ?? null
      }
    });
    response.status(200).json({ data: { id } });
  });

  return router;
}
