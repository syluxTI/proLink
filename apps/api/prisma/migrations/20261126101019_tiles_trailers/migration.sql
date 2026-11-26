-- CreateEnum
CREATE TYPE "TileSize" AS ENUM ('S', 'W', 'T', 'L');

-- CreateEnum
CREATE TYPE "TrailerStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- AlterTable
ALTER TABLE "Link" ADD COLUMN     "preview" JSONB,
ADD COLUMN     "previewFetchedAt" TIMESTAMP(3),
ADD COLUMN     "tileSize" "TileSize" NOT NULL DEFAULT 'S';

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "tasteNotes" TEXT,
ALTER COLUMN "theme" SET DEFAULT 'DARK';

-- CreateTable
CREATE TABLE "LinkTrailer" (
    "id" UUID NOT NULL,
    "linkId" UUID NOT NULL,
    "status" "TrailerStatus" NOT NULL DEFAULT 'PENDING',
    "source" TEXT NOT NULL DEFAULT 'local',
    "model" TEXT,
    "notes" TEXT,
    "script" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LinkTrailer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LinkTrailer_linkId_key" ON "LinkTrailer"("linkId");

-- AddForeignKey
ALTER TABLE "LinkTrailer" ADD CONSTRAINT "LinkTrailer_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "Link"("id") ON DELETE CASCADE ON UPDATE CASCADE;
