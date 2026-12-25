-- Add approverUserId to Quotation for user-scoped approval decisions
ALTER TABLE "Quotation" ADD COLUMN IF NOT EXISTS "approverUserId" TEXT;
