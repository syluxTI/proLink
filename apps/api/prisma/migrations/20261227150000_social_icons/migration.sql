-- CreateTable
CREATE TABLE "SocialIcon" (
    "id" UUID NOT NULL,
    "profileId" UUID NOT NULL,
    "platform" "Platform" NOT NULL,
    "url" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialIcon_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SocialIcon_profileId_position_idx" ON "SocialIcon"("profileId", "position");

-- AddForeignKey
ALTER TABLE "SocialIcon" ADD CONSTRAINT "SocialIcon_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "SocialIcon" ("id", "profileId", "platform", "url", "position", "createdAt", "updatedAt")
SELECT
    gen_random_uuid(),
    source."profileId",
    source."platform"::"Platform",
    source."url",
    (ROW_NUMBER() OVER (PARTITION BY source."profileId" ORDER BY source."ordinality") - 1)::INTEGER,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM (
    SELECT
        p."id" AS "profileId",
        entry.item->>'platform' AS "platform",
        entry.item->>'url' AS "url",
        entry.ordinality AS "ordinality"
    FROM "Profile" p
    CROSS JOIN LATERAL jsonb_array_elements(
        CASE
            WHEN jsonb_typeof(p."layout"->'icons'->'items') = 'array' THEN p."layout"->'icons'->'items'
            ELSE '[]'::JSONB
        END
    ) WITH ORDINALITY AS entry(item, ordinality)
    WHERE p."layout" IS NOT NULL
      AND jsonb_typeof(p."layout") = 'object'
) AS source
WHERE source."platform" IS NOT NULL
  AND source."url" IS NOT NULL
  AND source."url" <> ''
  AND source."platform" IN (SELECT unnest(enum_range(NULL::"Platform")::TEXT[]));
