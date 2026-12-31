DO $$
DECLARE
  duplicate_count integer;
BEGIN
  SELECT count(*) INTO duplicate_count
  FROM (
    SELECT "organizationId", "normalizedName"
    FROM "Company"
    WHERE "normalizedName" IS NOT NULL AND "normalizedName" <> ''
    GROUP BY "organizationId", "normalizedName"
    HAVING count(*) > 1
  ) dups;
  IF duplicate_count > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % duplicate company name groups found. Resolve them before adding uniqueness.', duplicate_count;
  END IF;

  SELECT count(*) INTO duplicate_count
  FROM (
    SELECT "organizationId", "gstinNormalized"
    FROM "Company"
    WHERE "gstinNormalized" IS NOT NULL AND "gstinNormalized" <> ''
    GROUP BY "organizationId", "gstinNormalized"
    HAVING count(*) > 1
  ) dups;
  IF duplicate_count > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % duplicate GSTIN groups found. Resolve them before adding uniqueness.', duplicate_count;
  END IF;

  SELECT count(*) INTO duplicate_count
  FROM (
    SELECT "organizationId", "companyId", "normalizedName"
    FROM "Contact"
    WHERE "companyId" IS NOT NULL
      AND "normalizedName" IS NOT NULL
      AND "normalizedName" <> ''
    GROUP BY "organizationId", "companyId", "normalizedName"
    HAVING count(*) > 1
  ) dups;
  IF duplicate_count > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % duplicate contact name/company groups found. Resolve them before adding uniqueness.', duplicate_count;
  END IF;

  SELECT count(*) INTO duplicate_count
  FROM (
    SELECT "organizationId", "companyId"
    FROM "Contact"
    WHERE "isPrimary" = true AND "companyId" IS NOT NULL
    GROUP BY "organizationId", "companyId"
    HAVING count(*) > 1
  ) dups;
  IF duplicate_count > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % companies have multiple primary contacts. Resolve them before adding the primary constraint.', duplicate_count;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "Company_organizationId_gstinNormalized_key"
  ON "Company"("organizationId", "gstinNormalized")
  WHERE "gstinNormalized" IS NOT NULL AND "gstinNormalized" <> '';

CREATE UNIQUE INDEX IF NOT EXISTS "Company_organizationId_normalizedName_key"
  ON "Company"("organizationId", "normalizedName")
  WHERE "normalizedName" IS NOT NULL AND "normalizedName" <> '';

CREATE UNIQUE INDEX IF NOT EXISTS "Contact_organizationId_companyId_normalizedName_key"
  ON "Contact"("organizationId", "companyId", "normalizedName")
  WHERE "companyId" IS NOT NULL
    AND "normalizedName" IS NOT NULL
    AND "normalizedName" <> '';

CREATE UNIQUE INDEX IF NOT EXISTS "Contact_organizationId_companyId_primary_key"
  ON "Contact"("organizationId", "companyId")
  WHERE "isPrimary" = true AND "companyId" IS NOT NULL;