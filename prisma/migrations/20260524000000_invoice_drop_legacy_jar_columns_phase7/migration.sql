-- Jar Balance Tracking (Phase 7): drop the legacy Invoice jar columns.
-- See docs/jar-balance-implementation-phases.plan.md.
--
-- Phase 4 dual-wrote these (`jarsQuantity` ← `jarsDeliveryQuantity`,
-- `jarsTotal` ← `waterDeliveryTotal`) so FE / WhatsApp templates could
-- migrate to the breakdown fields. Phase 7 retires them.
--
-- The semantics live on as:
--   jarsQuantity → use `jarsDeliveryQuantity` (same number)
--   jarsTotal    → use the in-service `waterDeliveryTotal` total; if a
--                  reader needs it they can reconstruct as
--                  `totalAmount − productsTotal − jarsOnHoldTotal − previousBalance`
--
-- ROLLBACK: re-add the columns NULLABLE (skip NOT NULL DEFAULT so we don't
-- back-write a stale snapshot on historical rows), then re-add the
-- dual-write in `InvoiceService.buildAndUpsert`. Future invoice rows will
-- repopulate them. There is no automated reverse migration here — Phase
-- 7's whole point is the cutover.

ALTER TABLE "Invoice"
  DROP COLUMN "jarsQuantity",
  DROP COLUMN "jarsTotal";
