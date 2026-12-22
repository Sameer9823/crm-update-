-- Add rejectedReason and rejectedAt columns to Deal.
--
-- This must be in a separate migration (and transaction) from the
-- ALTER TYPE "DealStage" ADD VALUE 'REJECTED' because PostgreSQL does not
-- allow new enum values in the same transaction as other changes.

ALTER TABLE "Deal"
  ADD COLUMN     "rejectedReason" TEXT,
  ADD COLUMN     "rejectedAt"     TIMESTAMP(3);
