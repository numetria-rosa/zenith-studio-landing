-- Zeen travel knowledge base: trip and info documents, draft status, unanswered questions, spreadsheet imports, feature votes.
-- CreateEnum
CREATE TYPE "WaKbStatus" AS ENUM ('DRAFT', 'LIVE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WaKbDocumentKind" ADD VALUE 'TRIP';
ALTER TYPE "WaKbDocumentKind" ADD VALUE 'INFO';


-- AlterTable
ALTER TABLE "WaKbDocument" ADD COLUMN     "status" "WaKbStatus" NOT NULL DEFAULT 'LIVE';

-- CreateTable
CREATE TABLE "WaUnansweredQuestion" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "firstAskedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAskedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "documentId" TEXT,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "WaUnansweredQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaImport" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REVIEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMP(3),
    "addedCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WaImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaImportRow" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "issues" JSONB,
    "include" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "WaImportRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaFeatureInterest" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT,
    "feature" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaFeatureInterest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WaUnansweredQuestion_agencyId_status_count_idx" ON "WaUnansweredQuestion"("agencyId", "status", "count");

-- CreateIndex
CREATE UNIQUE INDEX "WaUnansweredQuestion_agencyId_key_key" ON "WaUnansweredQuestion"("agencyId", "key");

-- CreateIndex
CREATE INDEX "WaImport_agencyId_createdAt_idx" ON "WaImport"("agencyId", "createdAt");

-- CreateIndex
CREATE INDEX "WaImportRow_importId_idx" ON "WaImportRow"("importId");

-- CreateIndex
CREATE UNIQUE INDEX "WaFeatureInterest_agencyId_feature_key" ON "WaFeatureInterest"("agencyId", "feature");

-- AddForeignKey
ALTER TABLE "WaUnansweredQuestion" ADD CONSTRAINT "WaUnansweredQuestion_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "WaAgency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaImport" ADD CONSTRAINT "WaImport_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "WaAgency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaImportRow" ADD CONSTRAINT "WaImportRow_importId_fkey" FOREIGN KEY ("importId") REFERENCES "WaImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaFeatureInterest" ADD CONSTRAINT "WaFeatureInterest_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "WaAgency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

