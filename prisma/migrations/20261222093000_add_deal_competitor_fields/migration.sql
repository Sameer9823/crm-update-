-- Add competitor fields to Deal (competitorName, competitorProduct,
-- competitorNotes, competitorFiles), which were added to the schema
-- without a matching migration.

-- The Deal table is quoted with its model-name casing ("Deal", as in all
-- existing migrations) and Prisma maps `Json` to JSONB on PostgreSQL
-- (see "metadata" JSONB in the Activity table, migration 20260925060617).

-- AlterTable
ALTER TABLE "Deal"
  ADD COLUMN     "competitorName" TEXT,
  ADD COLUMN     "competitorProduct" TEXT,
  ADD COLUMN     "competitorNotes" TEXT,
  ADD COLUMN     "competitorFiles" JSONB;
