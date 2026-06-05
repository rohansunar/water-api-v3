-- Phase 1: delivery and sale records are no longer sources for platform fees.
ALTER TABLE "Delivery" DROP COLUMN IF EXISTS "platformFeePct";
ALTER TABLE "Delivery" DROP COLUMN IF EXISTS "platformFeeAmount";

ALTER TABLE "Sale" DROP COLUMN IF EXISTS "platformFeePct";
ALTER TABLE "Sale" DROP COLUMN IF EXISTS "platformFeeAmount";

ALTER TABLE "BatchJob" DROP COLUMN IF EXISTS "deliveryFeePct";

ALTER TABLE "PlatformFeeLedgerEntry"
  DROP CONSTRAINT IF EXISTS "PlatformFeeLedgerEntry_batchJobId_fkey";
