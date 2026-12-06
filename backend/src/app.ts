import crypto from "node:crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { createAdminAuth, originGuard } from "./auth/admin-auth-http.js";
import type { AuditRecorder } from "./auth/audit.js";
import type { AuthService } from "./auth/auth-service.js";
import type { AppConfig } from "./config.js";
import { errorHandler, notFoundHandler } from "./http/error-handler.js";

export interface AppDependencies {
  auth?: { authService: AuthService; audit: AuditRecorder; sessionSecret: string };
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

  if (deps.auth) {
    const adminAuth = createAdminAuth({
      ...deps.auth,
      frontendOrigin: config.FRONTEND_ORIGIN,
      secureCookies: config.NODE_ENV === "production"
    });
    app.use("/api/v1/admin", adminAuth.loadSession);
    app.use("/api/v1/admin/auth", adminAuth.router);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
