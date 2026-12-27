ALTER TABLE "Subscription" ADD COLUMN "trialEndMailedAt" TIMESTAMP(3);

CREATE INDEX "Subscription_plan_status_trialEndMailedAt_idx" ON "Subscription"("plan", "status", "trialEndMailedAt");
