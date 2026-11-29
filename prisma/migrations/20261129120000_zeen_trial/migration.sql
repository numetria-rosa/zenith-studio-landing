-- Zeen free trial: set while the subscription is on its trial, cleared by the first real payment. Umrah never sets it.
ALTER TABLE "WaSubscription" ADD COLUMN "trialEndsAt" TIMESTAMP(3);
