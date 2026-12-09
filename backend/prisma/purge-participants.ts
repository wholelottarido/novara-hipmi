/**
 * Pre-launch reset: deletes ALL participant and guest data (owner decision 2026-12-09).
 *
 * Run by the owner from the EasyPanel console of the `backend` service, after a backup:
 *   HIPMI_ALLOW_PRODUCTION_DB=1 npm run purge:participants -w backend                    (preview only)
 *   HIPMI_ALLOW_PRODUCTION_DB=1 PURGE_EXECUTE=1 npm run purge:participants -w backend    (delete)
 *
 * - Without PURGE_EXECUTE=1 it only prints counts and registration numbers; nothing is changed.
 * - Targets: production (`novara_hipmi`, needs HIPMI_ALLOW_PRODUCTION_DB=1) or a disposable local
 *   database (never the shared VPS development database).
 * - Deleting requires typing the exact phrase shown (it contains the counts), runs in one transaction
 *   that locks the registration/guest tables, and aborts if the data changed after the preview.
 * - Keeps admin accounts, event settings, categories, payment settings (QRIS) and the audit log.
 *   Proof files are removed from PRIVATE_UPLOAD_DIR only after the transaction commits.
 * - Prints no names, emails or phone numbers.
 */
import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { z } from "zod";
import { PRODUCTION_DATABASES, IDENTITY_SQL, assertDatabaseTarget, describeDatabaseUrl, safeLabel } from "../src/infrastructure/database-target.js";
import { purgeParticipantData, previewParticipantPurge, type PurgeCounts } from "../src/infrastructure/participant-purge.js";
import { PrivateStorage } from "../src/infrastructure/private-storage.js";
import { createPrismaClient } from "../src/infrastructure/prisma.js";

const inputSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL wajib diisi."),
  HIPMI_ALLOW_PRODUCTION_DB: z.string().optional(),
  PURGE_EXECUTE: z.enum(["0", "1"]).default("0"),
  PURGE_CONFIRM: z.string().optional(),
  PURGE_REASON: z.string().trim().min(3).max(300).default("Reset data peserta dan tamu sebelum launch"),
  PRIVATE_UPLOAD_DIR: z.string().min(1).default("./.private-uploads")
});

const LABELS: Record<keyof PurgeCounts, string> = {
  registrations: "Pendaftaran",
  teamMembers: "Anggota tim",
  followProofs: "Bukti follow Instagram",
  paymentAttempts: "Percobaan pembayaran",
  paymentProofs: "Bukti transfer",
  tickets: "Tiket",
  attendances: "Check-in peserta",
  benefitRedemptions: "Penukaran benefit",
  emailOutbox: "Antrean/riwayat email",
  guests: "Tamu undangan",
  guestAttendances: "Check-in tamu",
  webhookEvents: "Webhook pembayaran"
};

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function resolveTarget(url: string, allowProduction: boolean): { database: string; production: boolean } {
  const { database } = describeDatabaseUrl(url);
  if (PRODUCTION_DATABASES.has(database)) {
    if (!allowProduction) fail(`Ditolak: ${safeLabel(url)} adalah database production. Set HIPMI_ALLOW_PRODUCTION_DB=1 untuk melanjutkan.`);
    return { database, production: true };
  }
  let target: ReturnType<typeof assertDatabaseTarget>;
  try {
    target = assertDatabaseTarget(url, "development");
  } catch {
    target = assertDatabaseTarget(url, "test");
  }
  if (!target.disposable) fail(`Ditolak: ${safeLabel(url)} adalah database development bersama; reset massal hanya untuk production atau database lokal.`);
  return { database, production: false };
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

function printCounts(counts: PurgeCounts) {
  for (const key of Object.keys(LABELS) as Array<keyof PurgeCounts>) console.log(`  ${LABELS[key].padEnd(24)} ${counts[key]}`);
}

async function main() {
  const parsed = inputSchema.safeParse(process.env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) console.error(`${issue.path.join(".")}: ${issue.message}`);
    process.exit(1);
  }
  const input = parsed.data;
  const target = resolveTarget(input.DATABASE_URL, input.HIPMI_ALLOW_PRODUCTION_DB === "1");
  console.log(`Target: ${safeLabel(input.DATABASE_URL)}${target.production ? " (PRODUCTION)" : ""}`);

  const db = createPrismaClient(input.DATABASE_URL);
  try {
    const [identity] = await db.$queryRawUnsafe<Array<{ database: string; role: string }>>(IDENTITY_SQL);
    if (identity?.database !== target.database) fail(`Identitas koneksi tidak cocok (${identity?.database ?? "?"}). Operasi dihentikan.`);
    console.log(`Preflight: current_database=${identity.database}, current_user=${identity.role}`);

    // Read-only snapshot; the purge itself re-counts under lock and refuses if anything changed.
    const preview = await previewParticipantPurge(db);
    console.log("\nData yang akan dihapus:");
    printCounts(preview.counts);
    if (preview.registrations.length > 0) {
      console.log("\nPendaftaran (no. registrasi · kategori · status · lunas · check-in · dibuat):");
      for (const row of preview.registrations) {
        console.log(`  ${row.publicRef} · ${row.category} · ${row.status} · ${row.paid ? "lunas" : "-"} · ${row.checkedIn ? "hadir" : "-"} · ${row.createdAt.toISOString()}`);
      }
    }
    if (preview.guests.length > 0) {
      console.log(`\nTamu: ${preview.guests.map((guest) => `${guest.invitationRef}${guest.checkedIn ? " (hadir)" : ""}`).join(", ")}`);
    }
    console.log("\nTetap aman: akun admin, pengaturan acara/kategori/harga, metode & QRIS pembayaran, audit log.");

    const total = (Object.keys(LABELS) as Array<keyof PurgeCounts>).reduce((sum, key) => sum + preview.counts[key], 0);
    if (total === 0) {
      console.log("\nTidak ada data peserta/tamu. Tidak ada yang dihapus.");
      return;
    }
    if (input.PURGE_EXECUTE !== "1") {
      console.log("\nMode pratinjau: TIDAK ada yang dihapus. Untuk menghapus, jalankan ulang dengan PURGE_EXECUTE=1 (setelah backup).");
      return;
    }

    const phrase = `HAPUS ${preview.counts.registrations} PESERTA ${preview.counts.guests} TAMU`;
    const confirmation = input.PURGE_CONFIRM ?? (process.stdin.isTTY ? await ask(`\nPenghapusan PERMANEN. Ketik persis "${phrase}" untuk melanjutkan: `) : "");
    if (confirmation !== phrase) fail("Konfirmasi tidak cocok. Tidak ada perubahan.");

    const result = await db.$transaction((tx) => purgeParticipantData(tx, { expected: preview.counts, reason: input.PURGE_REASON }), {
      maxWait: 10_000,
      timeout: 120_000
    });
    if (result.kind === "changed") {
      console.error("Data berubah sejak pratinjau (ada pendaftaran/aktivitas baru). Tidak ada yang dihapus; jalankan ulang untuk melihat data terbaru.");
      printCounts(result.actual);
      process.exitCode = 1;
      return;
    }

    const storage = new PrivateStorage(input.PRIVATE_UPLOAD_DIR);
    const removals = await Promise.allSettled(result.files.map((key) => storage.remove(key)));
    const fileErrors = removals.filter((removal) => removal.status === "rejected").length;
    console.log(`\nSelesai: data peserta dan tamu dihapus; ${result.files.length - fileErrors}/${result.files.length} file bukti dihapus dari penyimpanan.`);
    if (fileErrors > 0) console.log(`${fileErrors} file gagal dihapus (data di database sudah bersih; file yatim tidak bisa diakses lewat aplikasi).`);
    console.log("Satu catatan audit PARTICIPANT_DATA_PURGED ditambahkan.");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  const lines = error instanceof Error ? error.message.split("\n").map((line) => line.trim()).filter(Boolean) : [];
  const message = lines.at(-1) ?? (error instanceof Error && "code" in error ? String(error.code) : "unknown error");
  console.error(`Purge gagal, tidak ada perubahan di database: ${message}`);
  if (/lock timeout|canceling statement due to lock timeout/i.test(message)) console.error("Tabel sedang dipakai transaksi lain. Tunggu sebentar lalu jalankan ulang.");
  process.exitCode = 1;
});
