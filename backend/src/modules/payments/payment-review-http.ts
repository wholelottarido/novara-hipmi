import {
  paymentApproveRequestSchema,
  paymentQueueQuerySchema,
  paymentRejectRequestSchema,
  paymentRevokeRequestSchema,
  type AdminRole
} from "@hipmi/contracts";
import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { hashClientIp } from "../../auth/admin-auth-http.js";
import type { AuditRecorder } from "../../auth/audit.js";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import type { PrivateStorage } from "../../infrastructure/private-storage.js";
import type { PaymentReviewService } from "./payment-review.js";

/** Payment verification is an organizer task: ADMIN and DEVELOPER sessions. */
const REVIEW_ROLES: AdminRole[] = ["ADMIN", "DEVELOPER"];
const attemptParams = z.object({ id: z.uuid("ID pembayaran tidak valid.") });

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

export function createPaymentReviewRouter(options: {
  service: PaymentReviewService;
  storage: PrivateStorage;
  audit: AuditRecorder;
  sessionSecret: string;
  requireAdmin: (...roles: AdminRole[]) => RequestHandler;
}) {
  const { service, storage, audit, sessionSecret, requireAdmin } = options;
  const router = Router();

  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  router.get("/", requireAdmin(...REVIEW_ROLES), async (request, response) => {
    const parsed = paymentQueueQuerySchema.safeParse(request.query);
    if (!parsed.success) throw parsed.error;
    response.status(200).json({ data: await service.list(parsed.data) });
  });

  /** Streams a private proof to an authorized admin; never cached, never sniffed, sandboxed. */
  router.get("/proofs/:id/file", requireAdmin(...REVIEW_ROLES), validate("params", attemptParams), async (request, response) => {
    const { id } = request.params as { id: string };
    const proof = await service.proofFile(id);
    if (!proof) throw new AppError({ status: 404, code: "PROOF_NOT_FOUND", message: "Bukti tidak ditemukan." });
    let file;
    try {
      file = await storage.open(proof.key);
    } catch {
      throw new AppError({ status: 404, code: "PROOF_FILE_MISSING", message: "File bukti tidak ditemukan di penyimpanan." });
    }
    const session = request.adminSession as StoredAdminSession;
    await audit.record({
      actorId: session.admin.id,
      eventType: "PAYMENT_PROOF_VIEWED",
      entityType: "PaymentProof",
      entityId: id,
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret)
    });
    response.setHeader("Content-Type", proof.mimeType);
    response.setHeader("Content-Length", String(file.size));
    response.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(proof.originalName)}`);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    file.stream.pipe(response);
  });

  /** Streams an Instagram follow screenshot to an authorized admin (same protections as payment proofs). */
  router.get("/follow-proofs/:id/file", requireAdmin(...REVIEW_ROLES), validate("params", attemptParams), async (request, response) => {
    const { id } = request.params as { id: string };
    const proof = await service.followProofFile(id);
    if (!proof) throw new AppError({ status: 404, code: "PROOF_NOT_FOUND", message: "Screenshot tidak ditemukan." });
    let file;
    try {
      file = await storage.open(proof.key);
    } catch {
      throw new AppError({ status: 404, code: "PROOF_FILE_MISSING", message: "File screenshot tidak ditemukan di penyimpanan." });
    }
    const session = request.adminSession as StoredAdminSession;
    await audit.record({
      actorId: session.admin.id,
      eventType: "FOLLOW_PROOF_VIEWED",
      entityType: "FollowProof",
      entityId: id,
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret)
    });
    response.setHeader("Content-Type", proof.mimeType);
    response.setHeader("Content-Length", String(file.size));
    response.setHeader("Content-Disposition", `inline; filename="follow-${proof.account.toLowerCase()}.${proof.mimeType === "image/png" ? "png" : "jpg"}"`);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    file.stream.pipe(response);
  });

  router.post("/:id/approve", requireAdmin(...REVIEW_ROLES), validate("params", attemptParams), validate("body", paymentApproveRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { id } = request.params as { id: string };
    const body = request.body as { proofId: string; bankReference: string };
    const result = await service.approve({
      attemptId: id,
      proofId: body.proofId,
      bankReference: body.bankReference,
      adminId: session.admin.id,
      ipHash: hashClientIp(request, sessionSecret),
      ...requestIdOf(request)
    });
    response.status(200).json({ data: { ...result, status: "PAID" } });
  });

  router.post("/:id/reject", requireAdmin(...REVIEW_ROLES), validate("params", attemptParams), validate("body", paymentRejectRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { id } = request.params as { id: string };
    const body = request.body as { proofId: string; reason: string };
    const result = await service.reject({
      attemptId: id,
      proofId: body.proofId,
      reason: body.reason,
      adminId: session.admin.id,
      ipHash: hashClientIp(request, sessionSecret),
      ...requestIdOf(request)
    });
    response.status(200).json({ data: { ...result, status: "REJECTED" } });
  });

  router.post("/:id/revoke", requireAdmin(...REVIEW_ROLES), validate("params", attemptParams), validate("body", paymentRevokeRequestSchema), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { id } = request.params as { id: string };
    const { reason } = request.body as { reason: string };
    const result = await service.revokeApproval({ attemptId: id, reason, adminId: session.admin.id, ipHash: hashClientIp(request, sessionSecret), ...requestIdOf(request) });
    response.status(200).json({ data: { ...result, status: "REJECTED" } });
  });

  return router;
}
