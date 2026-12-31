ALTER TABLE "Company" ADD COLUMN "normalizedName" TEXT;
ALTER TABLE "Company" ADD COLUMN "gstinNormalized" TEXT;

ALTER TABLE "Contact" ADD COLUMN "normalizedName" TEXT;
ALTER TABLE "Contact" ADD COLUMN "isPrimary" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Company"
SET "normalizedName" = nullif(upper(regexp_replace(trim("name"), '\s+', ' ', 'g')), '')
WHERE "normalizedName" IS NULL;

UPDATE "Company"
SET "gstinNormalized" = nullif(regexp_replace(upper(coalesce("gstin", '')), '[\s-]', '', 'g'), '')
WHERE "gstinNormalized" IS NULL;

UPDATE "Contact"
SET "normalizedName" = nullif(upper(regexp_replace(trim("name"), '\s+', ' ', 'g')), '')
WHERE "normalizedName" IS NULL;

UPDATE "Contact" c
SET "isPrimary" = true
WHERE c."companyId" IS NOT NULL
  AND c."isPrimary" = false
  AND NOT EXISTS (
    SELECT 1
    FROM "Contact" other
    WHERE other."organizationId" = c."organizationId"
      AND other."companyId" = c."companyId"
      AND other."id" <> c."id"
  );

CREATE INDEX IF NOT EXISTS "Company_organizationId_normalizedName_index"
  ON "Company"("organizationId", "normalizedName");

CREATE INDEX IF NOT EXISTS "Company_organizationId_gstinNormalized_index"
  ON "Company"("organizationId", "gstinNormalized");

CREATE INDEX IF NOT EXISTS "Contact_organizationId_companyId_normalizedName_index"
  ON "Contact"("organizationId", "companyId", "normalizedName");