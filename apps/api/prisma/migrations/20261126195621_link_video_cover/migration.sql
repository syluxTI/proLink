-- CreateEnum
CREATE TYPE "CoverType" AS ENUM ('IMAGE', 'VIDEO');

-- AlterTable
ALTER TABLE "Link" ADD COLUMN     "coverMuted" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "coverType" "CoverType" NOT NULL DEFAULT 'IMAGE';
