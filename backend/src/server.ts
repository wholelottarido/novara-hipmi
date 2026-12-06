import "dotenv/config";
import { createApp, type AppDependencies } from "./app.js";
import { AuthService } from "./auth/auth-service.js";
import { PrismaAuditRecorder, PrismaAuthRepository } from "./auth/prisma-auth-repository.js";
import { readConfig } from "./config.js";
import { createPrismaClient } from "./infrastructure/prisma.js";

const config = readConfig();
const deps: AppDependencies = {};
let disconnect: (() => Promise<void>) | undefined;

if (config.DATABASE_URL && config.SESSION_SECRET) {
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
