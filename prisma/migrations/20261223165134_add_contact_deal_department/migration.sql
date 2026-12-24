-- Add department column to Contact and Deal tables
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "department" TEXT;
ALTER TABLE "Deal" ADD COLUMN IF NOT EXISTS "department" TEXT;