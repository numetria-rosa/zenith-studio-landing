-- Test rows are hidden from the admin's numbers unless asked for.
ALTER TABLE "ServiceProject" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WaAgency" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
-- There was no real client before this date: everything already here is the owner's own testing or a public demo.
UPDATE "ServiceProject" SET "isTest" = true WHERE "createdAt" < '2026-12-27';
UPDATE "WaAgency" SET "isTest" = true WHERE "createdAt" < '2026-12-27';

-- A Zeen Business request the owner can work through.
ALTER TABLE "ZeenBusinessRequest" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'NEW';
ALTER TABLE "ZeenBusinessRequest" ADD COLUMN "note" TEXT NOT NULL DEFAULT '';
ALTER TABLE "ZeenBusinessRequest" ADD COLUMN "contactedAt" TIMESTAMP(3);

-- Wrong passwords, kept for a day to limit guessing.
CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "ip" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LoginAttempt_createdAt_idx" ON "LoginAttempt"("createdAt");
