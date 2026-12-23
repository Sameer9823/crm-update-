-- Migration to align database schema with prisma/schema.prisma.
-- This captures all drift from `prisma migrate diff --from-migrations --to-schema`.
--
-- ORDER MATTERS:
--  1. Convert Deal.stage, DealStageHistory.stage/previousStage, Lead.status
--     to TEXT (breaks the enum type dependency).
--  2. Map old stage values (NEW_LEAD, CONTACTED, QUALIFIED, PROPOSAL,
--     NEGOTIATION) to new values (all text comparisons — safe regardless of
--     current enum contents). Mapping follows mapOldStageToNew() in
--     src/lib/deal-pipeline.ts.
--  3. Drop the old DealStage type and create the new one (without REJECTED
--     — added in Task 2).
--  4. Convert all columns back to the new DealStage type.
--  5. Create new enums, columns, tables, indexes, foreign keys.
--
-- Destructive DROPs (File, Folder, FileVersion, etc. tables/enums) are
-- intentionally NOT included — nothing in src/ references those DB objects
-- (they are plain TS types/interfaces).
-- AuditAction and NotificationType additions are in a separate migration.

-- ===========================================================================
-- Step 1: Convert stage columns to TEXT
-- ===========================================================================

ALTER TABLE "Deal" ALTER COLUMN "stage" DROP DEFAULT;
ALTER TABLE "Lead" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "Deal" ALTER COLUMN "stage" TYPE text;
ALTER TABLE "DealStageHistory" ALTER COLUMN "stage" TYPE text;
ALTER TABLE "DealStageHistory" ALTER COLUMN "previousStage" TYPE text;
ALTER TABLE "Lead" ALTER COLUMN "status" TYPE text;

-- ===========================================================================
-- Step 2: Map old stage values to new ones (all text comparisons — safe)
-- ===========================================================================

-- Deal.stage
UPDATE "Deal" SET stage = 'NEW' WHERE stage = 'NEW_LEAD';
UPDATE "Deal" SET stage = 'INTRODUCTION' WHERE stage = 'CONTACTED';
UPDATE "Deal" SET stage = 'PROJECT_OPPORTUNITY' WHERE stage = 'QUALIFIED';
UPDATE "Deal" SET stage = 'REQUESTED' WHERE stage = 'PROPOSAL';
UPDATE "Deal" SET stage = 'IN_PROCESS' WHERE stage = 'NEGOTIATION';

-- DealStageHistory.stage
UPDATE "DealStageHistory" SET stage = 'NEW' WHERE stage = 'NEW_LEAD';
UPDATE "DealStageHistory" SET stage = 'INTRODUCTION' WHERE stage = 'CONTACTED';
UPDATE "DealStageHistory" SET stage = 'PROJECT_OPPORTUNITY' WHERE stage = 'QUALIFIED';
UPDATE "DealStageHistory" SET stage = 'REQUESTED' WHERE stage = 'PROPOSAL';
UPDATE "DealStageHistory" SET stage = 'IN_PROCESS' WHERE stage = 'NEGOTIATION';

-- DealStageHistory.previousStage (nullable — NULLs are unaffected)
UPDATE "DealStageHistory" SET "previousStage" = 'NEW' WHERE "previousStage" = 'NEW_LEAD';
UPDATE "DealStageHistory" SET "previousStage" = 'INTRODUCTION' WHERE "previousStage" = 'CONTACTED';
UPDATE "DealStageHistory" SET "previousStage" = 'PROJECT_OPPORTUNITY' WHERE "previousStage" = 'QUALIFIED';
UPDATE "DealStageHistory" SET "previousStage" = 'REQUESTED' WHERE "previousStage" = 'PROPOSAL';
UPDATE "DealStageHistory" SET "previousStage" = 'IN_PROCESS' WHERE "previousStage" = 'NEGOTIATION';

-- Lead.status
UPDATE "Lead" SET status = 'NEW' WHERE status = 'NEW_LEAD';
UPDATE "Lead" SET status = 'INTRODUCTION' WHERE status = 'CONTACTED';
UPDATE "Lead" SET status = 'PROJECT_OPPORTUNITY' WHERE status = 'QUALIFIED';
UPDATE "Lead" SET status = 'REQUESTED' WHERE status = 'PROPOSAL';
UPDATE "Lead" SET status = 'IN_PROCESS' WHERE status = 'NEGOTIATION';

-- ===========================================================================
-- Step 3: Drop old DealStage type, create new one
-- ===========================================================================

DROP TYPE "DealStage";

CREATE TYPE "DealStage" AS ENUM ('NEW', 'INTRODUCTION', 'PROJECT_OPPORTUNITY', 'REQUESTED', 'IN_PROCESS', 'APPROVED', 'WON', 'LOST');

-- ===========================================================================
-- Step 4: Convert columns back to new DealStage type
-- ===========================================================================

ALTER TABLE "Deal" ALTER COLUMN "stage" TYPE "DealStage" USING (stage::text::"DealStage");
ALTER TABLE "DealStageHistory" ALTER COLUMN "stage" TYPE "DealStage" USING (stage::text::"DealStage");
ALTER TABLE "DealStageHistory" ALTER COLUMN "previousStage" TYPE "DealStage" USING ("previousStage"::text::"DealStage");
ALTER TABLE "Lead" ALTER COLUMN "status" TYPE "DealStage" USING (status::text::"DealStage");

ALTER TABLE "Deal" ALTER COLUMN "stage" SET DEFAULT 'NEW';
ALTER TABLE "Lead" ALTER COLUMN "status" SET DEFAULT 'NEW';

-- ===========================================================================
-- Step 5: Create new enums (before they are referenced by column types)
-- ===========================================================================

CREATE TYPE "DealEmailType" AS ENUM ('INTRODUCTION', 'QUOTATION', 'GENERAL');
CREATE TYPE "DealSubStatus" AS ENUM ('REACHED', 'TRIALS_ON', 'PENDING', 'COMMERCIAL_ISSUE', 'TECHNICAL_ISSUE', 'HOLD');
CREATE TYPE "InProcessSubStatus" AS ENUM ('REACHED', 'TRIALS_ON', 'PENDING', 'COMMERCIAL_ISSUE', 'TECHNICAL_ISSUE', 'HOLD');
CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED');

-- ===========================================================================
-- Step 6: Add new columns to Deal
-- ===========================================================================

ALTER TABLE "Deal"
  ADD COLUMN     "branch" TEXT,
  ADD COLUMN     "competitorDetails" TEXT,
  ADD COLUMN     "competitorPdfUrl" TEXT,
  ADD COLUMN     "customApplication" TEXT,
  ADD COLUMN     "customProjectType" TEXT,
  ADD COLUMN     "customPurpose" TEXT,
  ADD COLUMN     "inProcessSubStatus" "InProcessSubStatus",
  ADD COLUMN     "location" TEXT,
  ADD COLUMN     "pricePerQty" DECIMAL(15,2),
  ADD COLUMN     "projectType" TEXT,
  ADD COLUMN     "purposeOfProject" TEXT,
  ADD COLUMN     "qtyYr" DECIMAL(15,2),
  ADD COLUMN     "specsUrl" TEXT,
  ADD COLUMN     "subStatus" "DealSubStatus",
  ADD COLUMN     "uom" TEXT;

-- ===========================================================================
-- Step 7: Add new columns to DealItem
-- ===========================================================================

ALTER TABLE "DealItem"
  ADD COLUMN     "application" TEXT,
  ADD COLUMN     "comments" TEXT,
  ADD COLUMN     "projectType" TEXT,
  ADD COLUMN     "purpose" TEXT,
  ADD COLUMN     "uom" TEXT;

-- ===========================================================================
-- Step 8: Add new columns to DealStageHistory
-- ===========================================================================

ALTER TABLE "DealStageHistory"
  ADD COLUMN     "inProcessSubStatus" "InProcessSubStatus",
  ADD COLUMN     "previousInProcessSubStatus" "InProcessSubStatus";

-- ===========================================================================
-- Step 9: Add new column to Product
-- ===========================================================================

ALTER TABLE "Product" ADD COLUMN     "supplierGroup" TEXT;

-- ===========================================================================
-- Step 10: Create new tables
-- ===========================================================================

CREATE TABLE "DealEmail" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "type" "DealEmailType" NOT NULL,
    "to" TEXT NOT NULL,
    "cc" TEXT,
    "subject" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "comments" TEXT,
    "attachmentIds" TEXT[],
    "sentById" TEXT NOT NULL,
    "sentByName" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DealEmail_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "quotationNumber" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerLocation" TEXT,
    "contactName" TEXT,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "salespersonName" TEXT NOT NULL,
    "quotationDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validityDate" TIMESTAMP(3) NOT NULL,
    "deliveryDate" TIMESTAMP(3),
    "contractType" TEXT,
    "freight" TEXT,
    "billingBranch" TEXT,
    "source" TEXT,
    "termsTemplate" TEXT,
    "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "subtotal" DECIMAL(15,2) NOT NULL,
    "gstAmount" DECIMAL(15,2) NOT NULL,
    "totalAmount" DECIMAL(15,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QuotationItem" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "hsnCode" TEXT,
    "quantity" DECIMAL(15,3) NOT NULL,
    "unit" TEXT NOT NULL,
    "unitPrice" DECIMAL(15,2) NOT NULL,
    "gstRate" DECIMAL(5,2) NOT NULL,
    "gstAmount" DECIMAL(15,2) NOT NULL,
    "totalAmount" DECIMAL(15,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuotationItem_pkey" PRIMARY KEY ("id")
);

-- ===========================================================================
-- Step 10: Create indexes (IF NOT EXISTS — some may already exist)
-- ===========================================================================

CREATE INDEX IF NOT EXISTS "Deal_branch_idx" ON "Deal"("branch");
CREATE INDEX IF NOT EXISTS "Deal_subStatus_idx" ON "Deal"("subStatus");
CREATE INDEX IF NOT EXISTS "Lead_status_idx" ON "Lead"("status");
CREATE INDEX IF NOT EXISTS "Product_supplierGroup_idx" ON "Product"("supplierGroup");
CREATE INDEX IF NOT EXISTS "DealEmail_dealId_idx" ON "DealEmail"("dealId");
CREATE INDEX IF NOT EXISTS "DealEmail_sentAt_idx" ON "DealEmail"("sentAt");
CREATE UNIQUE INDEX IF NOT EXISTS "Quotation_quotationNumber_key" ON "Quotation"("quotationNumber");
CREATE INDEX IF NOT EXISTS "Quotation_dealId_idx" ON "Quotation"("dealId");
CREATE INDEX IF NOT EXISTS "Quotation_quotationNumber_idx" ON "Quotation"("quotationNumber");
CREATE INDEX IF NOT EXISTS "Quotation_status_idx" ON "Quotation"("status");
CREATE INDEX IF NOT EXISTS "QuotationItem_productId_idx" ON "QuotationItem"("productId");
CREATE INDEX IF NOT EXISTS "QuotationItem_quotationId_idx" ON "QuotationItem"("quotationId");

-- ===========================================================================
-- Step 12: Add foreign keys
-- ===========================================================================

ALTER TABLE "DealEmail" ADD CONSTRAINT "DealEmail_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DealEmail" ADD CONSTRAINT "DealEmail_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
