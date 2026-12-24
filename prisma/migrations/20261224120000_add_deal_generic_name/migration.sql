-- Add Deal columns required by the application schema (missing in DB)
ALTER TABLE "Deal" ADD COLUMN IF NOT EXISTS "genericName" TEXT;
ALTER TABLE "Deal" ADD COLUMN IF NOT EXISTS "introductionEmailContent" TEXT;

-- Add enum values defined in the schema but missing from the database
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MENTION';
ALTER TYPE "DailyReportStatus" ADD VALUE IF NOT EXISTS 'MISSEED';