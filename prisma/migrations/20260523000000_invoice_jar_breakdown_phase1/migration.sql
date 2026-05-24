-- Jar Balance Tracking (Phase 1): additive schema only.
-- See docs/jar-balance-implementation-phases.plan.md.
--
-- This migration is intentionally behaviour-free: it adds the columns
-- and enum value that later phases will read/write. No code reads or
-- writes these yet, so deploying this migration alone changes nothing
-- observable.

-- 1. Invoice jar breakdown columns. All NOT NULL DEFAULT 0/0.00 so
--    existing rows get a correct "we never tracked this" value with
--    no data backfill required.
ALTER TABLE "Invoice"
  ADD COLUMN "jarsDeliveryQuantity" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "jarsDeliveryTotal"    DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN "jarsOnHoldQuantity"   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "jarsOnHoldTotal"      DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN "jarsReturned"         INTEGER NOT NULL DEFAULT 0;

-- 2. AuditEntityType.CUSTOMER — needed by the Phase 6 admin
--    jar-balance adjustment endpoint, added ahead of time so the
--    later phase ships as code-only. Postgres requires ALTER TYPE
--    ADD VALUE outside a transaction; Prisma executes each
--    statement in this file separately, which satisfies that.
ALTER TYPE "AuditEntityType" ADD VALUE 'CUSTOMER';
