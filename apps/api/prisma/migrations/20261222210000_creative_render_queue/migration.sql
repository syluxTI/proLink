CREATE TYPE "CreativeRenderStatus" AS ENUM ('QUEUED', 'RENDERING', 'READY', 'FAILED');

ALTER TYPE "NotificationType" ADD VALUE 'CAMPAIGN_VIDEO_READY';
ALTER TYPE "NotificationType" ADD VALUE 'CAMPAIGN_VIDEO_FAILED';

CREATE TABLE "CreativeRender" (
    "id" UUID NOT NULL,
    "linkId" UUID NOT NULL,
    "scriptHash" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "targetDurationMs" INTEGER NOT NULL,
    "status" "CreativeRenderStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "filePath" TEXT,
    "bytes" INTEGER,
    "durationMs" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "youtubeVideoId" TEXT,
    "metaVideoId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreativeRender_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CreativeRender_linkId_scriptHash_format_targetDurationMs_key" ON "CreativeRender"("linkId", "scriptHash", "format", "targetDurationMs");

CREATE INDEX "CreativeRender_status_nextAttemptAt_createdAt_idx" ON "CreativeRender"("status", "nextAttemptAt", "createdAt");

CREATE INDEX "CreativeRender_status_lockedAt_idx" ON "CreativeRender"("status", "lockedAt");

ALTER TABLE "CreativeRender" ADD CONSTRAINT "CreativeRender_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "Link"("id") ON DELETE CASCADE ON UPDATE CASCADE;
