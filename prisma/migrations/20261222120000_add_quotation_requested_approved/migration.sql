-- Add REQUESTED and APPROVED to QuotationStatus enum
ALTER TYPE "QuotationStatus" ADD VALUE 'REQUESTED';
ALTER TYPE "QuotationStatus" ADD VALUE 'APPROVED';