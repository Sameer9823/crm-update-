ALTER TABLE "Quotation" ADD COLUMN IF NOT EXISTS "approverEmail" TEXT;
ALTER TABLE "Quotation" ADD COLUMN IF NOT EXISTS "approvalFromEmail" TEXT;
ALTER TABLE "Quotation" ADD COLUMN IF NOT EXISTS "approvalTokenHash" TEXT;
ALTER TABLE "Quotation" ADD COLUMN IF NOT EXISTS "approvalTokenExpiresAt" TIMESTAMP(3);
ALTER TABLE "Quotation" ADD COLUMN IF NOT EXISTS "approvalSentAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "Quotation_approvalTokenHash_key" ON "Quotation"("approvalTokenHash");
