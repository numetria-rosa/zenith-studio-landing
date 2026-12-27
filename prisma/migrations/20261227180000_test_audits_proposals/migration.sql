-- Test audits and proposals leave the admin lists, like test clients. Only rows the owner named "test" are marked; real businesses stay.
ALTER TABLE "AuditRequest" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Proposal" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
UPDATE "AuditRequest" SET "isTest" = true WHERE "createdAt" < '2026-12-27' AND "companyName" ~* '\mtest\M';
UPDATE "Proposal" SET "isTest" = true WHERE "createdAt" < '2026-12-27' AND "companyName" ~* '\mtest\M';
