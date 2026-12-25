-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "businessName" TEXT,
ADD COLUMN     "finalUrl" TEXT,
ADD COLUMN     "searchThemes" TEXT[],
ADD COLUMN     "assetsReadyAt" TIMESTAMP(3),
ADD COLUMN     "generatedCopy" JSONB,
ADD COLUMN     "imageAssets" JSONB,
ADD COLUMN     "imageRightsAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "policyAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "spendAuthorizedAt" TIMESTAMP(3);
