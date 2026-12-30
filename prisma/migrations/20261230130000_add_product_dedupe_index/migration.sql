-- Add a normalized duplicate key so duplicate detection is case- and
-- whitespace-insensitive. Replaces the legacy (organizationId, name, variant)
-- unique constraint, which was case-sensitive and ignored grade.

-- 1. Add the column (nullable so we can backfill).
ALTER TABLE "Product" ADD COLUMN "duplicateKey" TEXT;

-- 2. Backfill from existing rows.
UPDATE "Product"
SET "duplicateKey" = lower(trim(regexp_replace("name", '\s+', ' ', 'g')))
                   || '|' || lower(trim(coalesce("grade", '')))
                   || '|' || lower(trim(coalesce("variant", '')))
WHERE "duplicateKey" IS NULL;

-- 3. Check for collisions before creating the unique index.
-- If any duplicates exist, raise an error with a clear message and do NOT create the index.
-- This prevents silent data corruption and forces manual resolution.
DO $$
DECLARE
  dup_count integer;
BEGIN
  SELECT count(*) INTO dup_count
  FROM (
    SELECT "organizationId", "duplicateKey", count(*) as cnt
    FROM "Product"
    GROUP BY "organizationId", "duplicateKey"
    HAVING count(*) > 1
  ) dups;
  IF dup_count > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % duplicate product groups found in the database. 
Each group shares the same (name, grade, variant) ignoring case and extra spaces. 
Resolve these duplicates manually before re-running the migration. 
No data was deleted or merged.', dup_count;
  END IF;
END $$;

-- 3. Make it required.
ALTER TABLE "Product" ALTER COLUMN "duplicateKey" SET NOT NULL;

-- 4. Drop the legacy case-sensitive unique index.
DROP INDEX IF EXISTS "Product_organizationId_name_variant_key";

-- 5. Enforce the requested (name + grade + variant) uniqueness, normalized.
CREATE UNIQUE INDEX "Product_organizationId_duplicateKey_key"
  ON "Product" ("organizationId", "duplicateKey");
