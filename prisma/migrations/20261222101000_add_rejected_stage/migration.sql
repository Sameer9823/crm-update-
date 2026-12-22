-- Add REJECTED value to DealStage enum.
--
-- PostgreSQL requires ALTER TYPE ... ADD VALUE to run in its own transaction,
-- separate from any column additions that reference the new value.
-- The rejectedReason/rejectedAt columns are added in the next migration.

ALTER TYPE "DealStage" ADD VALUE 'REJECTED';
