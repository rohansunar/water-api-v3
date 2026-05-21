-- AlterTable
-- Phase 1 Preview→Confirm: persist per-customer overrides chosen by the seller
-- so the finish-day worker can merge them in buildDeliveryRow. Nullable, so
-- existing rows and the legacy POST /finish-day path are unaffected.
ALTER TABLE "BatchJob" ADD COLUMN "overrides" JSONB;
