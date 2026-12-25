-- CreateTable
CREATE TABLE "AdVisit" (
    "id" UUID NOT NULL,
    "profileId" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "gclid" VARCHAR(512) NOT NULL,
    "reference" TEXT NOT NULL,
    "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedAt" TIMESTAMP(3),
    "uploadError" TEXT,

    CONSTRAINT "AdVisit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdVisit_reference_key" ON "AdVisit"("reference");

-- CreateIndex
CREATE INDEX "AdVisit_gclid_idx" ON "AdVisit"("gclid");

-- CreateIndex
CREATE INDEX "AdVisit_uploadedAt_visitedAt_idx" ON "AdVisit"("uploadedAt", "visitedAt");

-- AddForeignKey
ALTER TABLE "AdVisit" ADD CONSTRAINT "AdVisit_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
