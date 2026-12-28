-- CreateEnum
CREATE TYPE "PageVisitScope" AS ENUM ('LANDING', 'PROFILE');

-- AlterTable
ALTER TABLE "User"
    ADD COLUMN "suspendedAt" TIMESTAMP(3),
    ADD COLUMN "suspendedReason" TEXT,
    ADD COLUMN "lastSeenAt" TIMESTAMP(3),
    ADD COLUMN "lastCountry" VARCHAR(2),
    ADD COLUMN "lastCity" TEXT,
    ADD COLUMN "activeSeconds" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ActivityEvent" (
    "id" BIGSERIAL NOT NULL,
    "userId" UUID NOT NULL,
    "type" VARCHAR(96) NOT NULL,
    "method" VARCHAR(8),
    "path" VARCHAR(255),
    "status" INTEGER,
    "ip" VARCHAR(64),
    "country" VARCHAR(2),
    "region" TEXT,
    "city" TEXT,
    "userAgent" VARCHAR(255),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageDay" (
    "userId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "seconds" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "UsageDay_pkey" PRIMARY KEY ("userId", "day")
);

-- CreateTable
CREATE TABLE "AccessLocation" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "country" VARCHAR(2) NOT NULL DEFAULT '',
    "region" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "hits" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PageVisit" (
    "id" BIGSERIAL NOT NULL,
    "scope" "PageVisitScope" NOT NULL,
    "profileId" UUID,
    "path" VARCHAR(255),
    "referrerHost" VARCHAR(255),
    "visitorKey" VARCHAR(64),
    "country" VARCHAR(2),
    "region" TEXT,
    "city" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PageVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubSession" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "ip" VARCHAR(64),
    "userAgent" VARCHAR(255),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "HubSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubAuditEntry" (
    "id" BIGSERIAL NOT NULL,
    "sessionId" VARCHAR(64),
    "actor" VARCHAR(120),
    "action" VARCHAR(64) NOT NULL,
    "targetUserId" UUID,
    "detail" JSONB,
    "ip" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubAuditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "User_lastSeenAt_idx" ON "User"("lastSeenAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_userId_createdAt_idx" ON "ActivityEvent"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_createdAt_idx" ON "ActivityEvent"("createdAt");

-- CreateIndex
CREATE INDEX "UsageDay_day_idx" ON "UsageDay"("day");

-- CreateIndex
CREATE UNIQUE INDEX "AccessLocation_userId_country_region_city_key" ON "AccessLocation"("userId", "country", "region", "city");

-- CreateIndex
CREATE INDEX "AccessLocation_userId_lastSeenAt_idx" ON "AccessLocation"("userId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "PageVisit_scope_createdAt_idx" ON "PageVisit"("scope", "createdAt");

-- CreateIndex
CREATE INDEX "PageVisit_profileId_createdAt_idx" ON "PageVisit"("profileId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "HubSession_tokenHash_key" ON "HubSession"("tokenHash");

-- CreateIndex
CREATE INDEX "HubSession_expiresAt_idx" ON "HubSession"("expiresAt");

-- CreateIndex
CREATE INDEX "HubAuditEntry_createdAt_idx" ON "HubAuditEntry"("createdAt");

-- CreateIndex
CREATE INDEX "HubAuditEntry_targetUserId_createdAt_idx" ON "HubAuditEntry"("targetUserId", "createdAt");

-- AddForeignKey
ALTER TABLE "ActivityEvent" ADD CONSTRAINT "ActivityEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageDay" ADD CONSTRAINT "UsageDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLocation" ADD CONSTRAINT "AccessLocation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PageVisit" ADD CONSTRAINT "PageVisit_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
