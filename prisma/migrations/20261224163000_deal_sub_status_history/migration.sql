CREATE TABLE "DealSubStatusHistory" (
  "id" TEXT NOT NULL,
  "dealId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "subStatus" "InProcessSubStatus" NOT NULL,
  "remark" TEXT,
  "userId" TEXT,
  "userName" TEXT,
  "mailSentAt" TIMESTAMP(3) WITH TIME ZONE,
  "mailTo" TEXT,
  "mailCc" TEXT,
  "createdAt" TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DealSubStatusHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DealSubStatusHistory_dealId_createdAt_idx" ON "DealSubStatusHistory"("dealId", "createdAt");
CREATE INDEX "DealSubStatusHistory_organizationId_idx" ON "DealSubStatusHistory"("organizationId");

ALTER TABLE "DealSubStatusHistory" ADD CONSTRAINT "DealSubStatusHistory_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DealSubStatusHistory" ADD CONSTRAINT "DealSubStatusHistory_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;