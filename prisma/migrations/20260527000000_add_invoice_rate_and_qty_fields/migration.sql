-- Add rate snapshot columns for jars (informational; self-auditable without
-- a join to Product). Both columns store the seller's isJarProduct price at
-- the time the invoice was generated/refreshed.
ALTER TABLE "Invoice"
  ADD COLUMN "jarsDeliveryRate"  DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN "jarsOnHoldRate"    DECIMAL(10, 2) NOT NULL DEFAULT 0.00;

-- Add product quantity counter (number of BILL Sale line items billed).
ALTER TABLE "Invoice"
  ADD COLUMN "productsSoldQty"   INTEGER NOT NULL DEFAULT 0;

-- Rename productsTotal → productsSoldTotal for API clarity.
-- Existing data is preserved; only the column name changes.
ALTER TABLE "Invoice"
  RENAME COLUMN "productsTotal" TO "productsSoldTotal";

-- Drop the jarsReturned snapshot column (was used for Phase 5 jar
-- reconciliation; no longer needed after schema simplification).
ALTER TABLE "Invoice"
  DROP COLUMN IF EXISTS "jarsReturned";
