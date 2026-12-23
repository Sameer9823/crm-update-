-- Add SALES_ORDER and PROFORMA_INVOICE to DealEmailType enum
-- This migration must run BEFORE any migration that uses these values

ALTER TYPE "DealEmailType" ADD VALUE 'SALES_ORDER';
ALTER TYPE "DealEmailType" ADD VALUE 'PROFORMA_INVOICE';