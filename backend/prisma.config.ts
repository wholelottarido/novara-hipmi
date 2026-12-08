import "dotenv/config";
import { defineConfig, env } from "prisma/config";
import {
  DatabaseTargetError,
  PRODUCTION_DATABASES,
  assertDatabaseTarget,
  describeDatabaseUrl,
  isDestructivePrismaCommand,
  isOfflinePrismaCommand,
  safeLabel
} from "./src/infrastructure/database-target.js";

/**
 * Guard every Prisma CLI command before it touches a database (see src/infrastructure/database-target.ts).
 * - generate/validate/format run offline and are never blocked.
 * - The production database is refused unless an authorized release runs `migrate deploy|status`
 *   with HIPMI_ALLOW_PRODUCTION_DB=1 (separate owner approval; never reset/dev/push/seed).
 * - Destructive commands (migrate dev/reset, db push/execute) only run on disposable local databases.
 */
function guardPrismaCommand() {
  const argv = process.argv.slice(2);
  const url = process.env.DATABASE_URL;
  if (isOfflinePrismaCommand(argv) || !url) return;

  const { database } = describeDatabaseUrl(url);
  if (PRODUCTION_DATABASES.has(database)) {
    const releaseCommand = argv.includes("migrate") && (argv.includes("deploy") || argv.includes("status"));
    if (process.env.HIPMI_ALLOW_PRODUCTION_DB === "1" && releaseCommand) return;
    throw new DatabaseTargetError(`Prisma ditolak: ${safeLabel(url)} adalah database production.`);
  }

  let target;
  try {
    target = assertDatabaseTarget(url, "development");
  } catch (developmentError) {
    try {
      target = assertDatabaseTarget(url, "test");
    } catch {
      throw developmentError;
    }
  }
  if (isDestructivePrismaCommand(argv) && !target.disposable) {
    throw new DatabaseTargetError(
      `Prisma ditolak: "${argv.join(" ")}" dapat menghapus data dan ${safeLabel(url)} bukan database lokal disposable. ` +
        "Untuk database development VPS gunakan `npm run db:deploy -w backend` / `npm run db:status -w backend`."
    );
  }
}

guardPrismaCommand();

// Offline commands (generate/validate/format) never connect; let them run during a deploy build
// even when DATABASE_URL is not injected into the build environment.
const offlineWithoutUrl = isOfflinePrismaCommand(process.argv.slice(2)) && !process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts"
  },
  datasource: {
    url: offlineWithoutUrl ? "postgresql://offline@localhost:5432/offline" : env("DATABASE_URL")
  }
});
