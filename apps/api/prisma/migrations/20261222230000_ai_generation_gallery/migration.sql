CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'VIDEO');
CREATE TYPE "MediaSource" AS ENUM ('UPLOAD', 'AI');
CREATE TYPE "GenerationStatus" AS ENUM ('PENDING', 'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELED');

ALTER TABLE "User" ADD COLUMN "aiGenerationsUsed" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "ProfileInsight" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "platform" "Platform",
    "sourceUrl" TEXT,
    "sourceHash" TEXT NOT NULL,
    "niche" TEXT,
    "positioning" TEXT,
    "audience" TEXT,
    "toneOfVoice" TEXT,
    "palette" TEXT[],
    "formats" TEXT[],
    "themes" TEXT[],
    "summary" TEXT,
    "raw" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProfileInsight_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "source" "MediaSource" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "thumbnailKey" TEXT,
    "mimeType" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "checksum" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "originalName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GenerationJob" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "status" "GenerationStatus" NOT NULL DEFAULT 'PENDING',
    "prompt" TEXT NOT NULL,
    "insightId" UUID,
    "provider" TEXT,
    "providerJobId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "assetId" UUID,
    "countedAt" TIMESTAMP(3),
    "canceledAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GenerationJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProfileInsight_userId_sourceHash_key" ON "ProfileInsight"("userId", "sourceHash");
CREATE INDEX "ProfileInsight_userId_createdAt_idx" ON "ProfileInsight"("userId", "createdAt");
CREATE UNIQUE INDEX "MediaAsset_storageKey_key" ON "MediaAsset"("storageKey");
CREATE INDEX "MediaAsset_userId_kind_createdAt_idx" ON "MediaAsset"("userId", "kind", "createdAt");
CREATE INDEX "MediaAsset_userId_deletedAt_idx" ON "MediaAsset"("userId", "deletedAt");
CREATE UNIQUE INDEX "GenerationJob_assetId_key" ON "GenerationJob"("assetId");
CREATE UNIQUE INDEX "GenerationJob_userId_idempotencyKey_key" ON "GenerationJob"("userId", "idempotencyKey");
CREATE INDEX "GenerationJob_status_nextAttemptAt_createdAt_idx" ON "GenerationJob"("status", "nextAttemptAt", "createdAt");
CREATE INDEX "GenerationJob_status_lockedAt_idx" ON "GenerationJob"("status", "lockedAt");
CREATE INDEX "GenerationJob_userId_createdAt_idx" ON "GenerationJob"("userId", "createdAt");
CREATE INDEX "GenerationJob_userId_countedAt_idx" ON "GenerationJob"("userId", "countedAt");

ALTER TABLE "ProfileInsight" ADD CONSTRAINT "ProfileInsight_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GenerationJob" ADD CONSTRAINT "GenerationJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GenerationJob" ADD CONSTRAINT "GenerationJob_insightId_fkey" FOREIGN KEY ("insightId") REFERENCES "ProfileInsight"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GenerationJob" ADD CONSTRAINT "GenerationJob_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
