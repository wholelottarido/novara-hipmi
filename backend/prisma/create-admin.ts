/**
 * Controlled admin provisioning (no public signup).
 *
 * Usage (local only):
 *   ADMIN_EMAIL=... ADMIN_ROLE=ADMIN|DEVELOPER|SCANNER ADMIN_PASSWORD=... npm run admin:create -w backend
 *
 * The password is read from the process environment (never from argv, so it does
 * not appear in process listings) and is never logged. Existing accounts are not
 * overwritten unless ADMIN_RESET_PASSWORD=1 is set.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { adminLoginRequestSchema, adminRoleSchema } from "@hipmi/contracts";
import { z } from "zod";
import { hashPassword } from "../src/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";

const inputSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL wajib diisi."),
  ADMIN_EMAIL: adminLoginRequestSchema.shape.email,
  ADMIN_ROLE: adminRoleSchema,
  ADMIN_PASSWORD: z.string().min(12, "Password admin minimal 12 karakter.").max(256),
  ADMIN_RESET_PASSWORD: z.enum(["0", "1"]).default("0")
});

const parsed = inputSchema.safeParse(process.env);
if (!parsed.success) {
  for (const issue of parsed.error.issues) console.error(`${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}
const input = parsed.data;

const target = new URL(input.DATABASE_URL);
if (!["127.0.0.1", "localhost"].includes(target.hostname) || target.port !== "5433") {
  console.error("Provisioning ditolak: target harus PostgreSQL lokal pada port 5433.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: input.DATABASE_URL }) });

async function main() {
  const email = input.ADMIN_EMAIL.trim().toLowerCase();
  const existing = await prisma.adminUser.findUnique({ where: { email }, select: { id: true } });

  if (existing && input.ADMIN_RESET_PASSWORD !== "1") {
    console.error("Akun sudah ada. Set ADMIN_RESET_PASSWORD=1 untuk mengganti password.");
    process.exitCode = 1;
    return;
  }

  const passwordHash = await hashPassword(input.ADMIN_PASSWORD);
  const admin = await prisma.$transaction(async (tx) => {
    const saved = existing
      ? await tx.adminUser.update({ where: { id: existing.id }, data: { passwordHash, role: input.ADMIN_ROLE, isActive: true } })
      : await tx.adminUser.create({ data: { email, passwordHash, role: input.ADMIN_ROLE } });
    if (existing) {
      await tx.adminSession.updateMany({ where: { adminId: saved.id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await tx.auditLog.create({
      data: {
        actorId: null,
        eventType: existing ? "ADMIN_PASSWORD_RESET_CLI" : "ADMIN_CREATED_CLI",
        entityType: "AdminUser",
        entityId: saved.id,
        newValues: { role: saved.role }
      }
    });
    return saved;
  });

  console.log(`Akun ${admin.role} ${existing ? "diperbarui" : "dibuat"} (id ${admin.id}).`);
}

main()
  .catch(() => {
    console.error("Provisioning admin gagal. Periksa koneksi database lokal dan migration.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
