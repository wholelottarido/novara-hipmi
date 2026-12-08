import type { AdminRole } from "@hipmi/contracts";
import { Router, type RequestHandler } from "express";
import type { StoredAdminSession } from "../../auth/auth-service.js";
import { AppError } from "../../http/app-error.js";
import type { DashboardService } from "./dashboard.js";

/** Every committee role opens the overview; SCANNER sessions get the door view only (enforced here, not in the UI). */
export function createDashboardRouter(options: { service: DashboardService; requireAdmin: (...roles: AdminRole[]) => RequestHandler }) {
  const { service, requireAdmin } = options;
  const router = Router();

  router.get("/", requireAdmin("ADMIN", "DEVELOPER", "SCANNER"), async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    const session = request.adminSession as StoredAdminSession;
    const view = await service.read(session.admin.role === "SCANNER" ? "door" : "full");
    if (!view) throw new AppError({ status: 404, code: "EVENT_NOT_CONFIGURED", message: "Acara belum dibuat." });
    response.status(200).json({ data: view });
  });

  return router;
}
