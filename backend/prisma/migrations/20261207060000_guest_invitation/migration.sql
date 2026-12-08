-- AlterEnum
ALTER TYPE "EmailKind" ADD VALUE 'GUEST_INVITATION';

-- AlterTable
ALTER TABLE "EmailOutbox" ADD COLUMN     "guestId" UUID,
ALTER COLUMN "registrationId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Guest" ADD COLUMN     "email" TEXT,
ADD COLUMN     "encryptedInviteToken" BYTEA,
ADD COLUMN     "inviteTokenHash" TEXT;

-- CreateIndex
CREATE INDEX "EmailOutbox_guestId_idx" ON "EmailOutbox"("guestId");

-- CreateIndex
CREATE UNIQUE INDEX "Guest_inviteTokenHash_key" ON "Guest"("inviteTokenHash");

-- AddForeignKey
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "EmailOutbox_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Every outbox row targets exactly one recipient record (participant registration or guest).
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "EmailOutbox_target_check" CHECK (("registrationId" IS NULL) <> ("guestId" IS NULL));
