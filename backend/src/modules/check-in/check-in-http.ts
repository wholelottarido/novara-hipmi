import {
  checkInConfirmRequestSchema,
  checkInScanRequestSchema,
  checkInUndoRequestSchema,
  SCANNER_UNDO_WINDOW_MINUTES,
  type AdminRole,
  type CheckInScanView
} from "@hipmi/contracts";
import { Router, type Request, type RequestHandler } from "express";
import { hashClientIp } from "../../auth/admin-auth-http.js";
import type { AuditRecorder } from "../../auth/audit.js";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import type { CheckInService, ResolvedCheckIn, UndoCheckInResult } from "./check-in.js";

/** The door: committee, organizer and developer sessions. */
const DOOR_ROLES: AdminRole[] = ["ADMIN", "DEVELOPER", "SCANNER"];

const MESSAGES: Record<Exclude<CheckInScanView["verdict"], "READY">, string> = {
  ALREADY_CHECKED_IN: "Sudah check-in sebelumnya.",
  NOT_PAID: "Pembayaran belum terverifikasi. Peserta belum boleh masuk.",
  TICKET_REVOKED: "QR ini sudah tidak berlaku (tiket dibatalkan atau diganti).",
  NOT_FOUND: "Kode tidak dikenali untuk acara ini."
};

const UNDO_ERRORS: Record<Exclude<UndoCheckInResult["kind"], "undone">, { status: number; code: string; message: string }> = {
  "not-found": { status: 404, code: "NOT_FOUND", message: "Kode tidak dikenali untuk acara ini." },
  "not-checked-in": { status: 409, code: "NOT_CHECKED_IN", message: "Belum ada check-in yang bisa dibatalkan." },
  "benefit-taken": { status: 409, code: "BENEFIT_TAKEN", message: "Benefit sudah diambil, jadi check-in tidak bisa dibatalkan." },
  "not-allowed": {
    status: 403,
    code: "UNDO_NOT_ALLOWED",
    message: `Petugas scanner hanya bisa membatalkan check-in yang ia catat sendiri, paling lama ${SCANNER_UNDO_WINDOW_MINUTES} menit setelahnya. Minta admin membatalkannya.`
  }
};

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

/** Audit keeps ids and outcome only: names stay out of the log. */
function auditEntity(resolved: ResolvedCheckIn): { entityType: string; entityId?: string } {
  if (resolved.guestId) return { entityType: "Guest", entityId: resolved.guestId };
  if (resolved.registrationId) return { entityType: "Registration", entityId: resolved.registrationId };
  return { entityType: "CheckIn" };
}

export function createCheckInRouter(options: {
  service: CheckInService;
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

  /** Look up a code without checking in (the door confirms after looking at the person). */
  router.post("/scan", requireAdmin(...DOOR_ROLES), validate("body", checkInScanRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { code } = request.body as { code: string };
    const resolved = await service.resolve(code);
    await audit.record({
      actorId: session.admin.id,
      eventType: "CHECK_IN_SCANNED",
      ...auditEntity(resolved),
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret),
      newValues: { verdict: resolved.view.verdict, method: resolved.view.method }
    });
    response.status(200).json({ data: resolved.view });
  });

  router.post("/confirm", requireAdmin(...DOOR_ROLES), validate("body", checkInConfirmRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { code, identityNote } = request.body as { code: string; identityNote?: string };
    const result = await service.confirm({ code, identityNote, adminId: session.admin.id });
    const base = { actorId: session.admin.id, ...auditEntity(result.resolved), ...requestIdOf(request), ipHash: hashClientIp(request, sessionSecret) };

    if (result.kind === "identity-required") {
      throw new AppError({
        status: 422,
        code: "IDENTITY_NOTE_REQUIRED",
        message: "Verifikasi identitas dulu, lalu tulis caranya (mis. KTP dicocokkan).",
        fieldErrors: { identityNote: ["Tulis cara identitas diverifikasi (minimal 3 karakter)."] }
      });
    }
    if (result.kind === "rejected") {
      const verdict = result.resolved.view.verdict === "READY" ? "NOT_FOUND" : result.resolved.view.verdict;
      await audit.record({ ...base, eventType: verdict === "ALREADY_CHECKED_IN" ? "CHECK_IN_DUPLICATE" : "CHECK_IN_REJECTED", newValues: { verdict, method: result.resolved.view.method } });
      // The scan view rides along so the door sees who it was and, for duplicates, when and by whom.
      response.status(verdict === "NOT_FOUND" ? 404 : 409).json({
        error: { code: verdict, message: MESSAGES[verdict], requestId: requestIdOf(request).requestId ?? "" },
        data: result.resolved.view
      });
      return;
    }
    await audit.record({
      ...base,
      eventType: result.resolved.guestId ? "GUEST_CHECKED_IN" : "PARTICIPANT_CHECKED_IN",
      newValues: { method: result.resolved.view.method },
      ...(identityNote ? { reason: identityNote } : {})
    });
    response.status(201).json({ data: result.resolved.view });
  });

  /** Undo a wrong check-in (OWN-1209-3). The role/time rule is enforced in the service, under the row lock. */
  router.post("/undo", requireAdmin(...DOOR_ROLES), validate("body", checkInUndoRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { code, reason } = request.body as { code: string; reason: string };
    const result = await service.undo({ code, adminId: session.admin.id, role: session.admin.role });
    if (result.kind !== "undone") throw new AppError(UNDO_ERRORS[result.kind]);
    await audit.record({
      actorId: session.admin.id,
      eventType: "CHECK_IN_UNDONE",
      ...auditEntity(result.resolved),
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret),
      reason,
      oldValues: { checkedInAt: result.previous.checkedInAt.toISOString(), checkedInById: result.previous.checkedInById },
      newValues: { role: session.admin.role }
    });
    response.status(200).json({ data: result.resolved.view });
  });

  return router;
}
