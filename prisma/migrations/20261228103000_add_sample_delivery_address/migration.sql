ALTER TABLE "SampleRequest" ADD COLUMN IF NOT EXISTS "deliveryAddressType" TEXT;
ALTER TABLE "SampleRequest" ADD COLUMN IF NOT EXISTS "deliveryRecipientName" TEXT;
ALTER TABLE "SampleRequest" ADD COLUMN IF NOT EXISTS "deliveryRecipientPhone" TEXT;
ALTER TABLE "SampleRequest" ADD COLUMN IF NOT EXISTS "deliveryCountry" TEXT;
ALTER TABLE "SampleRequest" ADD COLUMN IF NOT EXISTS "deliveryState" TEXT;
ALTER TABLE "SampleRequest" ADD COLUMN IF NOT EXISTS "deliveryCity" TEXT;
ALTER TABLE "SampleRequest" ADD COLUMN IF NOT EXISTS "deliveryPinCode" TEXT;