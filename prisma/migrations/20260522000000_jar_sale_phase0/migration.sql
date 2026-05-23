-- Jar Sale (Phase 0): bill delivery non-returned jars by reusing the existing
-- Product + Sale machinery. See docs/jar-sale-on-no-empty-return.plan.md.

-- 1. Flag identifying the single system-managed "Empty Jar" product per seller.
--    default(false) leaves every existing product untouched.
ALTER TABLE "Product" ADD COLUMN "isJarProduct" BOOLEAN NOT NULL DEFAULT false;

-- 3. Backfill: every existing seller gets exactly one "Empty Jar" product
--    (price 200.00). Idempotent via NOT EXISTS, so re-running is harmless.
INSERT INTO "Product" ("id", "sellerId", "name", "description", "price", "images", "isActive", "isJarProduct", "createdAt")
SELECT gen_random_uuid()::text, s."id", 'Empty Jar', NULL, 200.00, ARRAY[]::TEXT[], true, true, CURRENT_TIMESTAMP
FROM "Seller" s
WHERE NOT EXISTS (
  SELECT 1 FROM "Product" p
  WHERE p."sellerId" = s."id" AND p."isJarProduct" = true
);
