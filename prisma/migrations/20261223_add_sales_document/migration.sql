-- CreateEnum
CREATE TYPE "DealEmailType" AS ENUM ('INTRODUCTION', 'QUOTATION', 'GENERAL', 'SALES_ORDER', 'PROFORMA_INVOICE');

-- CreateEnum
CREATE TYPE "SalesDocType" AS ENUM ('SALES_ORDER', 'PROFORMA_INVOICE');

-- CreateEnum
CREATE TYPE "SalesDocStatus" AS ENUM ('ISSUED', 'CANCELLED');

-- AlterEnum (add values to existing DealEmailType)
ALTER TYPE "DealEmailType" ADD VALUE 'SALES_ORDER';
ALTER TYPE "DealEmailType" ADD VALUE 'PROFORMA_INVOICE';

-- CreateTable
CREATE TABLE "SalesDocument" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "type" "SalesDocType" NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "status" "SalesDocStatus" NOT NULL DEFAULT 'ISSUED',
    "docDate" TIMESTAMP(3) NOT NULL,
    "customerPoNumber" TEXT,
    "customerPoDate" TIMESTAMP(3),
    "expectedDeliveryDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "paymentTerms" TEXT,
    "deliveryAddress" TEXT,
    "remarks" TEXT,
    "billingBranchId" TEXT,
    "isInterState" BOOLEAN NOT NULL DEFAULT false,
    "customerName" TEXT NOT NULL,
    "customerGstin" TEXT,
    "customerAddress" TEXT,
    "customerState" TEXT,
    "sellerSnapshot" JSONB,
    "termsSnapshot" TEXT,
    "freightLabel" TEXT,
    "taxableTotal" DECIMAL(15,2) NOT NULL,
    "gstTotal" DECIMAL(15,2) NOT NULL,
    "grandTotal" DECIMAL(15,2) NOT NULL,
    "createdById" TEXT NOT NULL,
    "cancelledById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledReason" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesDocumentItem" (
    "id" TEXT NOT NULL,
    "salesDocumentId" TEXT NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "supplierGroup" TEXT,
    "hsnCode" TEXT,
    "quantity" DECIMAL(15,3) NOT NULL,
    "uom" TEXT NOT NULL,
    "unitPrice" DECIMAL(15,2) NOT NULL,
    "gstRate" DECIMAL(5,2) NOT NULL,
    "taxableAmount" DECIMAL(15,2) NOT NULL,
    "gstAmount" DECIMAL(15,2) NOT NULL,
    "totalAmount" DECIMAL(15,2) NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SalesDocumentItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalesDocument_seq_key" ON "SalesDocument"("seq");

-- CreateIndex
CREATE INDEX "SalesDocument_organizationId_idx" ON "SalesDocument"("organizationId");

-- CreateIndex
CREATE INDEX "SalesDocument_dealId_idx" ON "SalesDocument"("dealId");

-- CreateIndex
CREATE INDEX "SalesDocument_quotationId_idx" ON "SalesDocument"("quotationId");

-- CreateIndex
CREATE INDEX "SalesDocument_type_status_idx" ON "SalesDocument"("type", "status");

-- CreateIndex
CREATE INDEX "SalesDocument_createdAt_idx" ON "SalesDocument"("createdAt");

-- CreateIndex
CREATE INDEX "SalesDocumentItem_salesDocumentId_idx" ON "SalesDocumentItem"("salesDocumentId");

-- CreateIndex
CREATE INDEX "SalesDocumentItem_productId_idx" ON "SalesDocumentItem"("productId");

-- AddForeignKey
ALTER TABLE "SalesDocument" ADD CONSTRAINT "SalesDocument_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesDocument" ADD CONSTRAINT "SalesDocument_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesDocument" ADD CONSTRAINT "SalesDocument_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesDocument" ADD CONSTRAINT "SalesDocument_billingBranchId_fkey" FOREIGN KEY ("billingBranchId") REFERENCES "BillingBranch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesDocument" ADD CONSTRAINT "SalesDocument_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesDocument" ADD CONSTRAINT "SalesDocument_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesDocumentItem" ADD CONSTRAINT "SalesDocumentItem_salesDocumentId_fkey" FOREIGN KEY ("salesDocumentId") REFERENCES "SalesDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesDocumentItem" ADD CONSTRAINT "SalesDocumentItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;