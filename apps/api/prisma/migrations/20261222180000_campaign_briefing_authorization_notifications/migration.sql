-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'CAMPAIGN_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE 'CAMPAIGN_REJECTED';

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "city" TEXT,
ADD COLUMN     "region" TEXT,
ADD COLUMN     "radiusKm" INTEGER,
ADD COLUMN     "language" TEXT,
ADD COLUMN     "ageMin" INTEGER,
ADD COLUMN     "ageMax" INTEGER,
ADD COLUMN     "adCopy" TEXT,
ADD COLUMN     "aiCopyAllowed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "authorizedAt" TIMESTAMP(3),
ADD COLUMN     "authorizationVersion" TEXT;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "campaignId" UUID;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
