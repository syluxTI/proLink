-- CreateEnum
CREATE TYPE "ChannelLaunchStatus" AS ENUM ('PENDING', 'QUEUED', 'LAUNCHING', 'LIVE', 'PAUSED', 'FAILED', 'SKIPPED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'CAMPAIGN_LIVE';
ALTER TYPE "NotificationType" ADD VALUE 'CAMPAIGN_LAUNCH_FAILED';
ALTER TYPE "NotificationType" ADD VALUE 'CAMPAIGN_PAUSED';
ALTER TYPE "NotificationType" ADD VALUE 'CAMPAIGN_FINISHED';

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "launchedAt" TIMESTAMP(3),
ADD COLUMN     "timezone" TEXT;

-- AlterTable
ALTER TABLE "CampaignChannel" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "clicks" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "externalAccountId" TEXT,
ADD COLUMN     "externalAdId" TEXT,
ADD COLUMN     "externalAdSetId" TEXT,
ADD COLUMN     "externalBudgetId" TEXT,
ADD COLUMN     "externalCampaignId" TEXT,
ADD COLUMN     "externalCreativeId" TEXT,
ADD COLUMN     "externalStatus" TEXT,
ADD COLUMN     "impressions" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "launchError" TEXT,
ADD COLUMN     "launchStatus" "ChannelLaunchStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "launchedAt" TIMESTAMP(3),
ADD COLUMN     "lockedAt" TIMESTAMP(3),
ADD COLUMN     "lockedBy" TEXT,
ADD COLUMN     "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "reach" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "spentCents" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "CampaignChannel_launchStatus_nextAttemptAt_idx" ON "CampaignChannel"("launchStatus", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "CampaignChannel_launchStatus_lockedAt_idx" ON "CampaignChannel"("launchStatus", "lockedAt");
