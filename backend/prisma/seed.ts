import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL wajib diisi untuk menjalankan seed lokal.");
}

if (!databaseUrl.includes("127.0.0.1:5433") && !databaseUrl.includes("localhost:5433")) {
  throw new Error("Seed ditolak: target harus PostgreSQL lokal pada port 5433.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl })
});

async function main() {
  const event = await prisma.event.upsert({
    where: { slug: "hipmi-padel-demo" },
    update: {},
    create: {
      slug: "hipmi-padel-demo",
      title: "HIPMI Padel × Novara (Demo)",
      status: "DRAFT",
      timezone: "Asia/Jakarta",
      publishedContent: {
        notice: "Data demo. Informasi resmi menunggu konfirmasi panitia."
      },
      categories: {
        create: [
          {
            type: "TOURNAMENT",
            title: "Mini Tournament",
            priceIdr: 0,
            quota: 0,
            active: false
          },
          {
            type: "FUN_MATCH",
            title: "Fun Match",
            priceIdr: 0,
            quota: 0,
            active: false
          }
        ]
      },
      paymentSettings: {
        create: {
          activeMode: "MANUAL",
          midtransReady: false
        }
      }
    }
  });

  console.log(`Seed lokal selesai untuk event draft ${event.slug}.`);
}

main()
  .finally(async () => {
    await prisma.$disconnect();
  })
  .catch(() => {
    console.error("Seed lokal gagal. Periksa konfigurasi dan database lokal.");
    process.exitCode = 1;
  });
