-- CreateTable
CREATE TABLE "HubMfa" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "secret" TEXT NOT NULL,
    "lastStep" INTEGER,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HubMfa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubMfaChallenge" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "cookies" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "ip" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),

    CONSTRAINT "HubMfaChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HubMfa_email_key" ON "HubMfa"("email");

-- CreateIndex
CREATE UNIQUE INDEX "HubMfaChallenge_tokenHash_key" ON "HubMfaChallenge"("tokenHash");

-- CreateIndex
CREATE INDEX "HubMfaChallenge_expiresAt_idx" ON "HubMfaChallenge"("expiresAt");
