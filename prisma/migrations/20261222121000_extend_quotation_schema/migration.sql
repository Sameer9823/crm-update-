-- Extend Quotation schema with new fields and models

-- Add new columns to Quotation
ALTER TABLE "Quotation" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "companyId" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "contactId" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "createdById" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "billingBranchId" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "termsTemplateId" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "termsSnapshot" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "customerGstin" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "customerAddress" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "customerState" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "isInterState" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Quotation" ADD COLUMN "sellerSnapshot" JSONB;
ALTER TABLE "Quotation" ADD COLUMN "approvedById" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "approvedAt" TIMESTAMP(3);
ALTER TABLE "Quotation" ADD COLUMN "rejectedById" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "rejectedAt" TIMESTAMP(3);
ALTER TABLE "Quotation" ADD COLUMN "rejectedReason" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "requestedAt" TIMESTAMP(3);
ALTER TABLE "Quotation" ADD COLUMN "seq" SERIAL;

-- Update existing Quotation rows with organizationId from Deal
UPDATE "Quotation" q
SET "organizationId" = d."organizationId",
    "createdById" = d."ownerId",
    "companyId" = d."companyId",
    "contactId" = d."contactId"
FROM "Deal" d
WHERE q."dealId" = d."id";

-- Make organizationId and createdById NOT NULL after backfill
ALTER TABLE "Quotation" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Quotation" ALTER COLUMN "createdById" SET NOT NULL;

-- Add unique constraint on seq
CREATE UNIQUE INDEX "Quotation_seq_key" ON "Quotation"("seq");

-- Add new columns to QuotationItem
ALTER TABLE "QuotationItem" ADD COLUMN "supplierGroup" TEXT;
ALTER TABLE "QuotationItem" ADD COLUMN "taxableAmount" DECIMAL(15,2) NOT NULL DEFAULT 0;
ALTER TABLE "QuotationItem" ADD COLUMN "sort" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "QuotationItem" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now();

-- Create BillingBranch table
CREATE TABLE "BillingBranch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "state" TEXT,
    "gstin" TEXT,
    "bankAccountName" TEXT,
    "bankName" TEXT,
    "bankBranch" TEXT,
    "bankAccountNo" TEXT,
    "bankIfsc" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingBranch_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "BillingBranch_organizationId_idx" ON "BillingBranch"("organizationId");
CREATE INDEX IF NOT EXISTS "BillingBranch_isActive_idx" ON "BillingBranch"("isActive");

ALTER TABLE "BillingBranch" ADD CONSTRAINT "BillingBranch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create TermsTemplate table
CREATE TABLE "TermsTemplate" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lines" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TermsTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TermsTemplate_organizationId_idx" ON "TermsTemplate"("organizationId");
CREATE INDEX IF NOT EXISTS "TermsTemplate_isActive_idx" ON "TermsTemplate"("isActive");

ALTER TABLE "TermsTemplate" ADD CONSTRAINT "TermsTemplate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Add foreign keys for Quotation
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_billingBranchId_fkey" FOREIGN KEY ("billingBranchId") REFERENCES "BillingBranch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_termsTemplateId_fkey" FOREIGN KEY ("termsTemplateId") REFERENCES "TermsTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Update existing Quotation status from DRAFT to REQUESTED
UPDATE "Quotation" SET "status" = 'REQUESTED' WHERE "status" = 'DRAFT';

-- Change default status to REQUESTED
ALTER TABLE "Quotation" ALTER COLUMN "status" SET DEFAULT 'REQUESTED';

-- Add indexes for Quotation
CREATE INDEX IF NOT EXISTS "Quotation_organizationId_idx" ON "Quotation"("organizationId");
CREATE INDEX IF NOT EXISTS "Quotation_dealId_idx" ON "Quotation"("dealId");
CREATE INDEX IF NOT EXISTS "Quotation_status_idx" ON "Quotation"("status");
CREATE INDEX IF NOT EXISTS "Quotation_quotationNumber_idx" ON "Quotation"("quotationNumber");
CREATE INDEX IF NOT EXISTS "Quotation_createdAt_idx" ON "Quotation"("createdAt");

-- Add hsnCode and gstRate to Product
ALTER TABLE "Product" ADD COLUMN "hsnCode" TEXT;
ALTER TABLE "Product" ADD COLUMN "gstRate" DECIMAL(5,2);

-- Add gstin to Company
ALTER TABLE "Company" ADD COLUMN "gstin" TEXT;

-- Add quotations relations (already exist via foreign keys)