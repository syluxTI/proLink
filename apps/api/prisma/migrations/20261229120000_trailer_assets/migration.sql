-- CreateTable
CREATE TABLE "TrailerAsset" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "linkId" UUID,
    "platform" "Platform" NOT NULL,
    "label" TEXT,
    "handle" TEXT,
    "url" TEXT,
    "source" TEXT NOT NULL DEFAULT 'local',
    "model" TEXT,
    "notes" TEXT,
    "script" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrailerAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrailerAsset_userId_createdAt_idx" ON "TrailerAsset"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "TrailerAsset_linkId_idx" ON "TrailerAsset"("linkId");

-- AddForeignKey
ALTER TABLE "TrailerAsset" ADD CONSTRAINT "TrailerAsset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrailerAsset" ADD CONSTRAINT "TrailerAsset_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "Link"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "TrailerAsset" ("id", "userId", "linkId", "platform", "label", "handle", "url", "source", "model", "notes", "script", "createdAt")
SELECT
    gen_random_uuid(),
    p."userId",
    l."id",
    l."platform",
    l."label",
    l."handle",
    l."url",
    t."source",
    t."model",
    t."notes",
    t."script",
    t."createdAt"
FROM "LinkTrailer" t
JOIN "Link" l ON l."id" = t."linkId"
JOIN "Profile" p ON p."id" = l."profileId"
WHERE t."status" = 'READY'
  AND t."script" IS NOT NULL
  AND jsonb_typeof(t."script") = 'object';
