-- Migrate existing DRAFT quotations that have requestedAt set to REQUESTED
UPDATE "Quotation" SET status = 'REQUESTED' WHERE status = 'DRAFT' AND "requestedAt" IS NOT NULL;
