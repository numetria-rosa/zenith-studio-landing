-- Zeen custom trips: the agency's own rules and guide prices, and the brief of each client who wants a trip planned.
ALTER TABLE "WaAgentSettings" ADD COLUMN "customTrips" JSONB;
ALTER TABLE "WaLead" ADD COLUMN "brief" JSONB;
-- Zeen Solo, the plan for independent agents (sold through partners only).
ALTER TYPE "WaPlan" ADD VALUE 'SOLO';
