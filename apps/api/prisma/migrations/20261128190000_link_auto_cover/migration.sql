-- AlterTable
ALTER TABLE "Link" ADD COLUMN     "autoCoverUrl" TEXT,
ADD COLUMN     "autoCoverType" "CoverType",
ADD COLUMN     "autoCoverSource" TEXT,
ADD COLUMN     "autoCoverAt" TIMESTAMP(3);
