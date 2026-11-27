-- Zeen travel step 4: lead pipeline, chat assignment, internal notes, marketing consent, hand-off alerts and assignment, payment link.
-- CreateEnum
CREATE TYPE "WaLeadStage" AS ENUM ('NEW', 'QUALIFIED', 'QUOTE_SENT', 'DEPOSIT_PAID', 'BOOKED', 'LOST');

-- AlterTable
ALTER TABLE "WaMembership" ADD COLUMN     "alertOptInAt" TIMESTAMP(3),
ADD COLUMN     "alertPhone" TEXT,
ADD COLUMN     "lastAssignedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "WaAgentSettings" ADD COLUMN     "handoffMode" TEXT NOT NULL DEFAULT 'everyone',
ADD COLUMN     "handoffRecipientIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "paymentLinkUrl" TEXT;

-- AlterTable
ALTER TABLE "WaContact" ADD COLUMN     "marketingOptInAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "WaConversation" ADD COLUMN     "assigneeId" TEXT;

-- AlterTable
ALTER TABLE "WaLead" ADD COLUMN     "destination" TEXT,
ADD COLUMN     "followUpAt" TIMESTAMP(3),
ADD COLUMN     "ownerId" TEXT,
ADD COLUMN     "quoteExpiresAt" TIMESTAMP(3),
ADD COLUMN     "quoteSentAt" TIMESTAMP(3),
ADD COLUMN     "stage" "WaLeadStage" NOT NULL DEFAULT 'NEW',
ADD COLUMN     "tripType" TEXT,
ADD COLUMN     "value" INTEGER;

-- CreateTable
CREATE TABLE "WaInternalNote" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaInternalNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WaInternalNote_agencyId_idx" ON "WaInternalNote"("agencyId");

-- CreateIndex
CREATE INDEX "WaInternalNote_conversationId_idx" ON "WaInternalNote"("conversationId");

-- AddForeignKey
ALTER TABLE "WaInternalNote" ADD CONSTRAINT "WaInternalNote_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WaConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

