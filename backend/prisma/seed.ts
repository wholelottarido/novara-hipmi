/**
 * Safe, idempotent development seed.
 *
 * - Runs only on allowlisted development databases (local Laragon or the VPS dev DB through the
 *   SSH tunnel); production and test databases are refused (src/infrastructure/database-target.ts).
 * - Creates a DRAFT demo event with inactive categories (price 0, quota 0) and MANUAL payment
 *   settings. Every write is an upsert with `update: {}`: re-running never duplicates rows and
 *   never overwrites values changed later through the application.
 * - Contains no participant data, credentials, bank details or invented event facts.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { IDENTITY_SQL, assertDatabaseTarget, safeLabel, verifyConnectedIdentity, type DatabaseTarget } from "../src/infrastructure/database-target.js";

const databaseUrl = process.env.DATABASE_URL;
let targetLabel = "";
let target: DatabaseTarget;
try {
  target = assertDatabaseTarget(databaseUrl, "development");
  targetLabel = `${safeLabel(databaseUrl as string)} (${target.kind})`;
} catch (error) {
  console.error(`Seed ditolak. ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl as string }) });
const SLUG = "hipmi-padel-demo";

async function main() {
  console.log(`Seed development → ${targetLabel}`);
  const identity = await verifyConnectedIdentity(() => prisma.$queryRawUnsafe(IDENTITY_SQL), target);
  console.log(`Preflight: current_database=${identity.database}, current_user=${identity.role}`);
  const before = await prisma.event.findUnique({ where: { slug: SLUG }, select: { id: true } });

  const event = await prisma.event.upsert({
    where: { slug: SLUG },
    update: {},
    create: {
      slug: SLUG,
      title: "BREAK THE COURT: VOLUME 1 (Demo)",
      status: "DRAFT",
      timezone: "Asia/Jakarta",
      // Placeholder schedule (not final) until the organizer confirms the date.
      eventDate: new Date("2026-12-12T15:00:00+07:00"),
      publishedContent: {
        notice: "Data demo. Informasi resmi menunggu konfirmasi panitia.",
        schedule: { endsAt: "2026-12-12T14:00:00.000Z", confirmed: false }
      }
    }
  });

  for (const category of [
    { type: "TOURNAMENT" as const, title: "Mini Tournament" },
    { type: "FUN_MATCH" as const, title: "Fun Match" }
  ]) {
    await prisma.category.upsert({
      where: { eventId_type: { eventId: event.id, type: category.type } },
      update: {},
      create: { eventId: event.id, type: category.type, title: category.title, priceIdr: 0, quota: 0, active: false }
    });
  }

  await prisma.paymentSettings.upsert({
    where: { eventId: event.id },
    update: {},
    create: { eventId: event.id, activeMode: "MANUAL", midtransReady: false }
  });

  const counts = {
    categories: await prisma.category.count({ where: { eventId: event.id } }),
    paymentSettings: await prisma.paymentSettings.count({ where: { eventId: event.id } })
  };
  console.log(
    `Seed selesai: event ${SLUG} ${before ? "sudah ada (tidak diubah)" : "dibuat"} · status ${event.status} · ` +
      `kategori ${counts.categories} · pengaturan pembayaran ${counts.paymentSettings}.`
  );
}

main()
  .catch((error: unknown) => {
    console.error(`Seed gagal: ${error instanceof Error ? error.message.split("\n")[0] : "unknown error"}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
