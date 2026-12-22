-- CreateEnum
CREATE TYPE "SampleStatus" AS ENUM ('REQUESTED', 'TEAM_IN_PROCESS', 'DISPATCHED', 'REACHED', 'REJECTED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "RoleType" ADD VALUE 'SAMPLE_TEAM';

-- CreateTable
CREATE TABLE "SampleRequest" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "organizationId" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "companyId" TEXT,
    "contactId" TEXT,
    "requestedById" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerLocation" TEXT,
    "contactName" TEXT,
    "requestedDate" DATE NOT NULL,
    "validityDate" DATE NOT NULL,
    "expectedDeliveryDate" DATE,
    "instructions" TEXT,
    "deliveryAddress" TEXT,
    "selfDelivery" BOOLEAN NOT NULL DEFAULT false,
    "projectQuantity" DECIMAL(15,3),
    "projectPrice" DECIMAL(15,2),
    "status" "SampleStatus" NOT NULL DEFAULT 'REQUESTED',
    "rejectedReason" TEXT,
    "cancelledReason" TEXT,
    "docketNo" TEXT,
    "courierName" TEXT,
    "transportMode" TEXT,
    "dispatchedAt" TIMESTAMP(3),
    "dispatchedById" TEXT,
    "reachedAt" TIMESTAMP(3),
    "teamNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SampleRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SampleItem" (
    "id" TEXT NOT NULL,
    "sampleRequestId" TEXT NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "supplierGroup" TEXT,
    "quantity" DECIMAL(15,3) NOT NULL,
    "uom" TEXT NOT NULL,
    "batchCount" INTEGER NOT NULL DEFAULT 1,
    "price" DECIMAL(15,2),
    "amount" DECIMAL(15,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SampleItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SampleRequestEvent" (
    "id" TEXT NOT NULL,
    "sampleRequestId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "fromStatus" "SampleStatus",
    "toStatus" "SampleStatus" NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SampleRequestEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SampleRequest_number_key" ON "SampleRequest"("number");

-- CreateIndex
CREATE INDEX "SampleRequest_organizationId_idx" ON "SampleRequest"("organizationId");

-- CreateIndex
CREATE INDEX "SampleRequest_dealId_idx" ON "SampleRequest"("dealId");

-- CreateIndex
CREATE INDEX "SampleRequest_status_idx" ON "SampleRequest"("status");

-- CreateIndex
CREATE INDEX "SampleRequest_requestedById_idx" ON "SampleRequest"("requestedById");

-- CreateIndex
CREATE INDEX "SampleRequest_createdAt_idx" ON "SampleRequest"("createdAt");

-- CreateIndex
CREATE INDEX "SampleItem_sampleRequestId_idx" ON "SampleItem"("sampleRequestId");

-- CreateIndex
CREATE INDEX "SampleItem_productId_idx" ON "SampleItem"("productId");

-- CreateIndex
CREATE INDEX "SampleRequestEvent_sampleRequestId_idx" ON "SampleRequestEvent"("sampleRequestId");

-- CreateIndex
CREATE INDEX "SampleRequestEvent_organizationId_idx" ON "SampleRequestEvent"("organizationId");

-- CreateIndex
CREATE INDEX "SampleRequestEvent_createdAt_idx" ON "SampleRequestEvent"("createdAt");

-- AddForeignKey
ALTER TABLE "SampleRequest" ADD CONSTRAINT "SampleRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleRequest" ADD CONSTRAINT "SampleRequest_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleRequest" ADD CONSTRAINT "SampleRequest_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleRequest" ADD CONSTRAINT "SampleRequest_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleRequest" ADD CONSTRAINT "SampleRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleRequest" ADD CONSTRAINT "SampleRequest_dispatchedById_fkey" FOREIGN KEY ("dispatchedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleItem" ADD CONSTRAINT "SampleItem_sampleRequestId_fkey" FOREIGN KEY ("sampleRequestId") REFERENCES "SampleRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleItem" ADD CONSTRAINT "SampleItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleRequestEvent" ADD CONSTRAINT "SampleRequestEvent_sampleRequestId_fkey" FOREIGN KEY ("sampleRequestId") REFERENCES "SampleRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleRequestEvent" ADD CONSTRAINT "SampleRequestEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleRequestEvent" ADD CONSTRAINT "SampleRequestEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;