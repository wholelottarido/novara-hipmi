/**
 * One-time, controlled bootstrap of the PRODUCTION database (owner decision 2026-12-08).
 *
 * Run by the owner from the EasyPanel console of the `backend` service, after a backup and after
 * `prisma migrate deploy`:
 *   HIPMI_ALLOW_PRODUCTION_DB=1 ADMIN_EMAIL=panitia@example.com npm run bootstrap:production -w backend
 *
 * - Refuses every database except production (`novara_hipmi`) and requires HIPMI_ALLOW_PRODUCTION_DB=1
 *   plus typing the database name as confirmation (or BOOTSTRAP_CONFIRM=novara_hipmi when no TTY).
 * - Idempotent and never overwrites: if an event already exists it is left untouched; an existing
 *   admin account is skipped (password reset needs ADMIN_RESET_PASSWORD=1).
 * - Creates only a DRAFT event (registration stays closed), two inactive categories (price 0,
 *   quota 0: set real values in the admin panel), MANUAL payment and one admin account.
 * - Contains no participant data, credentials, bank details or invented event facts. Passwords are
 *   typed hidden (or read from the process environment, never argv) and stored only as hashes.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { adminLoginRequestSchema, adminRoleSchema } from "@hipmi/contracts";
import { z } from "zod";
import { hashPassword } from "../src/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { bootstrapProduction } from "../src/infrastructure/production-bootstrap.js";
import { IDENTITY_SQL, PRODUCTION_DATABASES, describeDatabaseUrl, safeLabel } from "../src/infrastructure/database-target.js";
import { promptConfirmed, promptHidden } from "./cli-prompt.js";

const PRODUCTION_MIN_PASSWORD = 12;

const inputSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL wajib diisi."),
  HIPMI_ALLOW_PRODUCTION_DB: z.literal("1", { message: "Set HIPMI_ALLOW_PRODUCTION_DB=1 untuk bootstrap production." }),
  ADMIN_EMAIL: adminLoginRequestSchema.shape.email,
  ADMIN_ROLE: adminRoleSchema.default("ADMIN"),
  ADMIN_PASSWORD: z.string().max(256).optional(),
  ADMIN_DEVELOPER_PASSWORD: z.string().max(256).optional(),
  ADMIN_RESET_PASSWORD: z.enum(["0", "1"]).default("0"),
  BOOTSTRAP_CONFIRM: z.string().optional()
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function readInput() {
  const parsed = inputSchema.safeParse(process.env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) console.error(`${issue.path.join(".")}: ${issue.message}`);
    process.exit(1);
  }
  const input = { ...parsed.data };

  const { database } = describeDatabaseUrl(input.DATABASE_URL);
  if (!PRODUCTION_DATABASES.has(database)) {
    fail(`Ditolak: ${safeLabel(input.DATABASE_URL)} bukan database production. Untuk development gunakan db:seed dan admin:create.`);
  }
  console.log(`Target: ${safeLabel(input.DATABASE_URL)} (PRODUCTION)`);

  const confirmation = input.BOOTSTRAP_CONFIRM ?? (await promptHidden(`Ketik nama database (${database}) untuk melanjutkan: `));
  if (confirmation !== database) fail("Konfirmasi tidak cocok. Tidak ada perubahan.");

  if (input.ADMIN_PASSWORD === undefined) input.ADMIN_PASSWORD = await promptConfirmed("Password akun", false);
  if (input.ADMIN_ROLE === "DEVELOPER" && input.ADMIN_DEVELOPER_PASSWORD === undefined) {
    input.ADMIN_DEVELOPER_PASSWORD = await promptConfirmed("Password developer (membuka menu Metode pembayaran)", true);
  }
  for (const [label, value] of [["ADMIN_PASSWORD", input.ADMIN_PASSWORD], ["ADMIN_DEVELOPER_PASSWORD", input.ADMIN_DEVELOPER_PASSWORD]] as const) {
    if (value !== undefined && value.length < PRODUCTION_MIN_PASSWORD) fail(`${label}: minimal ${PRODUCTION_MIN_PASSWORD} karakter di production.`);
  }
  if (input.ADMIN_DEVELOPER_PASSWORD !== undefined && input.ADMIN_ROLE !== "DEVELOPER") fail("ADMIN_DEVELOPER_PASSWORD hanya untuk ADMIN_ROLE=DEVELOPER.");
  if (input.ADMIN_DEVELOPER_PASSWORD !== undefined && input.ADMIN_DEVELOPER_PASSWORD === input.ADMIN_PASSWORD) {
    fail("ADMIN_DEVELOPER_PASSWORD harus berbeda dari ADMIN_PASSWORD.");
  }
  return { ...input, ADMIN_PASSWORD: input.ADMIN_PASSWORD as string, database };
}

async function main() {
  const input = await readInput();
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: input.DATABASE_URL }) });
  try {
    const [identity] = await prisma.$queryRawUnsafe<Array<{ database: string; role: string }>>(IDENTITY_SQL);
    if (identity?.database !== input.database) fail(`Identitas koneksi tidak cocok (${identity?.database ?? "?"}). Operasi dihentikan.`);
    console.log(`Preflight: current_database=${identity.database}, current_user=${identity.role}`);

    const admin = {
      email: input.ADMIN_EMAIL,
      role: input.ADMIN_ROLE,
      passwordHash: await hashPassword(input.ADMIN_PASSWORD),
      developerPasswordHash: input.ADMIN_DEVELOPER_PASSWORD ? await hashPassword(input.ADMIN_DEVELOPER_PASSWORD) : null,
      resetPassword: input.ADMIN_RESET_PASSWORD === "1"
    };
    const result = await prisma.$transaction((tx) => bootstrapProduction(tx, admin));
    const eventText =
      result.event === "created"
        ? `event ${result.eventSlug} dibuat (DRAFT, 2 kategori nonaktif, pembayaran MANUAL)`
        : `event ${result.eventSlug} sudah ada (tidak diubah)`;
    const adminText = {
      created: `akun ${input.ADMIN_ROLE} dibuat`,
      updated: `password akun ${input.ADMIN_ROLE} diganti (sesi lama dicabut)`,
      skipped: "akun sudah ada, dilewati (set ADMIN_RESET_PASSWORD=1 untuk mengganti password)"
    }[result.admin];
    console.log(`Bootstrap selesai: ${eventText}; ${adminText}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const lines = error instanceof Error ? error.message.split("\n").map((line) => line.trim()).filter(Boolean) : [];
  const message = lines.at(-1) ?? (error instanceof Error && "code" in error ? String(error.code) : "unknown error");
  console.error(`Bootstrap production gagal: ${message}`);
  if (/does not exist/i.test(message)) console.error("Tabel belum ada: jalankan migration (db:deploy) terlebih dahulu.");
  process.exitCode = 1;
});
