import { REPORT_CSV_KINDS, type AdminRole, type ReportCsvKind } from "@hipmi/contracts";
import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { hashClientIp } from "../../auth/admin-auth-http.js";
import type { AuditRecorder } from "../../auth/audit.js";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { AppError } from "../../http/app-error.js";
import { validate } from "../../http/validate.js";
import type { ReportService } from "./reports.js";

/** Reports hold names, contacts and money: organizers only (SCANNER 403). */
const MANAGE_ROLES: AdminRole[] = ["ADMIN", "DEVELOPER"];
const csvParams = z.object({ kind: z.enum(REPORT_CSV_KINDS, "Jenis laporan tidak dikenal.") });

function requestIdOf(request: Request): { requestId?: string } {
  const id: unknown = request.id;
  return typeof id === "string" || typeof id === "number" ? { requestId: String(id) } : {};
}

const noEvent = () => new AppError({ status: 404, code: "EVENT_NOT_CONFIGURED", message: "Acara belum dibuat." });

export function createReportRouter(options: {
  service: ReportService;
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

  router.get("/", requireAdmin(...MANAGE_ROLES), async (_request, response) => {
    const view = await service.read();
    if (!view) throw noEvent();
    response.status(200).json({ data: view });
  });

  router.get("/:kind.csv", requireAdmin(...MANAGE_ROLES), validate("params", csvParams), async (request, response) => {
    const session = request.adminSession as StoredAdminSession;
    const { kind } = request.params as { kind: ReportCsvKind };
    const body = await service.csv(kind);
    if (body === null) throw noEvent();
    await audit.record({
      actorId: session.admin.id,
      eventType: "REPORT_EXPORTED",
      entityType: "Report",
      entityId: kind,
      ...requestIdOf(request),
      ipHash: hashClientIp(request, sessionSecret)
    });
    const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename="laporan-${kind}-${day}.csv"`);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.status(200).send(body);
  });

  return router;
}
