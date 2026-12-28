-- Add a stable, database-generated Project ID to every deal.
-- Existing rows are numbered oldest-created first, so IDs are stable and
-- never reused. The sequence is moved past the backfilled maximum before the
-- column starts using it as its default.
ALTER TABLE "Deal" ADD COLUMN "projectId" INTEGER;

UPDATE "Deal" AS d
SET "projectId" = ranked.rn
FROM (
  SELECT ctid, row_number() OVER (ORDER BY "createdAt" ASC, ctid ASC) AS rn
  FROM "Deal"
) AS ranked
WHERE d.ctid = ranked.ctid;

ALTER TABLE "Deal" ALTER COLUMN "projectId" SET NOT NULL;

CREATE UNIQUE INDEX "Deal_projectId_key" ON "Deal"("projectId");

CREATE SEQUENCE IF NOT EXISTS "Deal_projectId_seq";
ALTER TABLE "Deal" ALTER COLUMN "projectId" SET DEFAULT nextval('"Deal_projectId_seq"'::regclass);
SELECT setval(
  '"Deal_projectId_seq"',
  COALESCE((SELECT MAX("projectId") FROM "Deal"), 0) + 1,
  false
);