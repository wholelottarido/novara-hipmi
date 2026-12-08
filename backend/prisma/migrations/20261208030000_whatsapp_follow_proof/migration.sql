-- CreateEnum
CREATE TYPE "FollowAccount" AS ENUM ('HIPMI_PT_UNJ', 'SKITRAW');

-- AlterTable
ALTER TABLE "Registration" ADD COLUMN     "whatsapp" TEXT;

-- CreateTable
CREATE TABLE "FollowProof" (
    "id" UUID NOT NULL,
    "registrationId" UUID NOT NULL,
    "account" "FollowAccount" NOT NULL,
    "privateStorageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollowProof_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FollowProof_privateStorageKey_key" ON "FollowProof"("privateStorageKey");

-- CreateIndex
CREATE UNIQUE INDEX "FollowProof_registrationId_account_key" ON "FollowProof"("registrationId", "account");

-- AddForeignKey
ALTER TABLE "FollowProof" ADD CONSTRAINT "FollowProof_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

