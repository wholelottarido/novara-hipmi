/**
 * Controlled admin provisioning (no public signup).
 *
 * Interactive (recommended; passwords are typed hidden, never echoed, logged or stored in shell history):
 *   $env:ADMIN_EMAIL="panitia@example.com"; $env:ADMIN_ROLE="ADMIN"; npm run admin:create -w backend
 *
 * Non-interactive: ADMIN_PASSWORD / ADMIN_DEVELOPER_PASSWORD from the process environment (never argv).
 *
 * - Runs only on allowlisted development databases (local Laragon or the VPS dev DB through the
 *   SSH tunnel); the production database is refused (src/infrastructure/database-target.ts).
 * - DEVELOPER accounts may get a separate developer password (DeveloperCredential): the normal
 *   password opens an ADMIN session, the developer password a DEVELOPER session.
 * - Existing accounts change only with ADMIN_RESET_PASSWORD=1 (their active sessions are revoked).
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { adminLoginRequestSchema, adminRoleSchema } from "@hipmi/contracts";
import { z } from "zod";
import { hashPassword } from "../src/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { IDENTITY_SQL, assertDatabaseTarget, minimumPasswordLength, safeLabel, verifyConnectedIdentity, type DatabaseTarget } from "../src/infrastructure/database-target.js";


const inputSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL wajib diisi."),
  ADMIN_EMAIL: adminLoginRequestSchema.shape.email,
  ADMIN_ROLE: adminRoleSchema,
  ADMIN_PASSWORD: z.string().max(256).optional(),
  ADMIN_DEVELOPER_PASSWORD: z.string().max(256).optional(),
  ADMIN_RESET_PASSWORD: z.enum(["0", "1"]).default("0")
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Reads a line from the TTY without echoing it. */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      reject(new Error("Terminal tidak interaktif: set ADMIN_PASSWORD lewat environment."));
      return;
    }
    process.stdout.write(question);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n" || char === "\u0004") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function promptConfirmed(label: string, optional: boolean): Promise<string | undefined> {
  const first = await promptHidden(`${label}${optional ? " (Enter untuk lewati)" : ""}: `);
  if (optional && first === "") return undefined;
  const second = await promptHidden(`Ulangi ${label.toLowerCase()}: `);
  if (first !== second) fail(`${label}: input tidak sama.`);
  return first;
}

async function readInput() {
  const parsed = inputSchema.safeParse(process.env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) console.error(`${issue.path.join(".")}: ${issue.message}`);
    process.exit(1);
  }
  const input = { ...parsed.data };

  // Validate the target before asking for any secret.
  let target: DatabaseTarget;
  try {
    target = assertDatabaseTarget(input.DATABASE_URL, "development");
    console.log(`Target: ${safeLabel(input.DATABASE_URL)} (${target.kind})`);
  } catch (error) {
    fail(`Provisioning ditolak. ${error instanceof Error ? error.message : String(error)}`);
  }
  // Owner decision 2026-12-06: minimum 4 characters on every development target.
  const minLength = minimumPasswordLength(target);

  if (input.ADMIN_PASSWORD === undefined) input.ADMIN_PASSWORD = await promptConfirmed("Password akun", false);
  if (input.ADMIN_ROLE === "DEVELOPER" && input.ADMIN_DEVELOPER_PASSWORD === undefined) {
    input.ADMIN_DEVELOPER_PASSWORD = await promptConfirmed("Password developer (membuka menu Metode pembayaran)", true);
  }

  for (const [label, value] of [["ADMIN_PASSWORD", input.ADMIN_PASSWORD], ["ADMIN_DEVELOPER_PASSWORD", input.ADMIN_DEVELOPER_PASSWORD]] as const) {
    if (value !== undefined && value.length < minLength) fail(`${label}: minimal ${minLength} karakter untuk target ${target.kind}.`);
  }
  if (input.ADMIN_DEVELOPER_PASSWORD !== undefined && input.ADMIN_ROLE !== "DEVELOPER") {
    fail("ADMIN_DEVELOPER_PASSWORD hanya untuk ADMIN_ROLE=DEVELOPER.");
  }
  if (input.ADMIN_DEVELOPER_PASSWORD !== undefined && input.ADMIN_DEVELOPER_PASSWORD === input.ADMIN_PASSWORD) {
    fail("ADMIN_DEVELOPER_PASSWORD harus berbeda dari ADMIN_PASSWORD.");
  }
  return { ...input, ADMIN_PASSWORD: input.ADMIN_PASSWORD as string, target };
}

async function main() {
  const input = await readInput();
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: input.DATABASE_URL }) });
  try {
    const identity = await verifyConnectedIdentity(() => prisma.$queryRawUnsafe(IDENTITY_SQL), input.target);
    console.log(`Preflight: current_database=${identity.database}, current_user=${identity.role}`);
    const email = input.ADMIN_EMAIL.trim().toLowerCase();
    const existing = await prisma.adminUser.findUnique({ where: { email }, select: { id: true } });
    if (existing && input.ADMIN_RESET_PASSWORD !== "1") {
      fail("Akun sudah ada. Set ADMIN_RESET_PASSWORD=1 untuk mengganti password.");
    }

    const passwordHash = await hashPassword(input.ADMIN_PASSWORD);
    const developerPasswordHash = input.ADMIN_DEVELOPER_PASSWORD ? await hashPassword(input.ADMIN_DEVELOPER_PASSWORD) : null;
    const admin = await prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.adminUser.update({ where: { id: existing.id }, data: { passwordHash, role: input.ADMIN_ROLE, isActive: true } })
        : await tx.adminUser.create({ data: { email, passwordHash, role: input.ADMIN_ROLE } });
      if (existing) {
        await tx.adminSession.updateMany({ where: { adminId: saved.id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      if (developerPasswordHash) {
        await tx.developerCredential.upsert({
          where: { adminId: saved.id },
          create: { adminId: saved.id, passwordHash: developerPasswordHash },
          update: { passwordHash: developerPasswordHash, rotatedAt: new Date() }
        });
      } else if (saved.role !== "DEVELOPER") {
        await tx.developerCredential.deleteMany({ where: { adminId: saved.id } });
      }
      await tx.auditLog.create({
        data: {
          actorId: null,
          eventType: existing ? "ADMIN_PASSWORD_RESET_CLI" : "ADMIN_CREATED_CLI",
          entityType: "AdminUser",
          entityId: saved.id,
          newValues: { role: saved.role, developerCredential: Boolean(developerPasswordHash) }
        }
      });
      return saved;
    });
    console.log(`Akun ${admin.role} ${existing ? "diperbarui" : "dibuat"} (id ${admin.id})${developerPasswordHash ? " + password developer" : ""}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(`Provisioning admin gagal: ${error instanceof Error ? error.message.split("\n")[0] : "unknown error"}`);
  process.exitCode = 1;
});
