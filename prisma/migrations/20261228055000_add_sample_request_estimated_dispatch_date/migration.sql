-- Add estimated dispatch date for sample requests that have been taken up.
ALTER TABLE "SampleRequest" ADD COLUMN "estimatedDispatchDate" DATE;