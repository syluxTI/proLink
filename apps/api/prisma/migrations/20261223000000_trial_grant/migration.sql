CREATE TABLE "TrialGrant" (
    "id" UUID NOT NULL,
    "emailHash" TEXT NOT NULL,
    "firstGrantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "grants" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TrialGrant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TrialGrant_emailHash_key" ON "TrialGrant"("emailHash");
