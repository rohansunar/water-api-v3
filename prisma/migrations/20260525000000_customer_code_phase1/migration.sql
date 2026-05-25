-- Customer ID (Area-wise) — Phase 1: additive schema only.
-- See docs/customer-id-area-wise.api-v1.plan.md.
--
-- Behaviour-free migration: adds the columns that later phases will
-- read/write. No code reads/writes these yet, so deploying alone changes
-- nothing observable.
--
--   Customer.customerCode        — nullable seller-scoped external code
--                                  (e.g. "P0001"). Standard Postgres
--                                  UNIQUE treats NULLs as distinct, so
--                                  the bulk of pre-existing customers
--                                  (NULL code) coexist without collision.
--   DeliveryDayAndArea.codePrefix       — optional prefix per area.
--   DeliveryDayAndArea.nextCustomerSeq  — sequence counter, atomically
--                                         incremented by the Phase 2
--                                         allocator helper.

ALTER TABLE "Customer"
  ADD COLUMN "customerCode" TEXT;

ALTER TABLE "DeliveryDayAndArea"
  ADD COLUMN "codePrefix"      TEXT,
  ADD COLUMN "nextCustomerSeq" INTEGER NOT NULL DEFAULT 1;

-- Matches the Prisma `@@unique([sellerId, customerCode])` on Customer.
-- Phase 3's error translator relies on this constraint to convert a
-- duplicate write into a 409 ConflictException via Prisma's P2002.
CREATE UNIQUE INDEX "Customer_sellerId_customerCode_key"
  ON "Customer" ("sellerId", "customerCode");
