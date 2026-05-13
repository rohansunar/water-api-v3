-- Phase 1: High-Scale Delivery System Schema Hardening
-- 1. Drop Seller.platformFeeBalance (replaced by SellerWallet table)
-- 2. Replace Delivery.date (DateTime) with Delivery.deliveryDate (DATE)
-- 3. Add unique constraint Delivery (customerId, deliveryDate)
-- 4. Add BatchJob table & FK on Delivery.batchJobId
-- 5. Add SellerWallet table (1:1 with Seller)
-- 6. Augment PlatformFeeLedgerEntry with balanceBefore/balanceAfter/batchJobId
-- 7. Widen PlatformFeeLedgerEntry.amount precision to (14,2)

-- CreateEnum
CREATE TYPE "BatchJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- DropIndex
DROP INDEX "Delivery_customerId_date_idx";
DROP INDEX "Delivery_sellerId_date_idx";
DROP INDEX "Delivery_riderId_date_idx";

-- AlterTable: Delivery
ALTER TABLE "Delivery"
  DROP COLUMN "date",
  ADD COLUMN "deliveryDate" DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN "batchJobId" TEXT;

-- AlterTable: Seller
ALTER TABLE "Seller" DROP COLUMN "platformFeeBalance";

-- AlterTable: PlatformFeeLedgerEntry
ALTER TABLE "PlatformFeeLedgerEntry"
  ADD COLUMN "balanceBefore" DECIMAL(14,2),
  ADD COLUMN "balanceAfter" DECIMAL(14,2),
  ADD COLUMN "batchJobId" TEXT,
  ALTER COLUMN "amount" SET DATA TYPE DECIMAL(14,2);

-- CreateTable: BatchJob
CREATE TABLE "BatchJob" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "deliveryDate" DATE NOT NULL,
    "status" "BatchJobStatus" NOT NULL DEFAULT 'QUEUED',
    "totalCustomers" INTEGER NOT NULL DEFAULT 0,
    "processedCustomers" INTEGER NOT NULL DEFAULT 0,
    "failedCustomers" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BatchJob_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BatchJob_sellerId_deliveryDate_idx" ON "BatchJob"("sellerId", "deliveryDate");
CREATE INDEX "BatchJob_status_idx" ON "BatchJob"("status");

-- CreateTable: SellerWallet
CREATE TABLE "SellerWallet" (
    "sellerId" TEXT NOT NULL,
    "balance" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellerWallet_pkey" PRIMARY KEY ("sellerId")
);

-- CreateIndex: Delivery
CREATE UNIQUE INDEX "Delivery_customerId_deliveryDate_key" ON "Delivery"("customerId", "deliveryDate");
CREATE INDEX "Delivery_sellerId_deliveryDate_idx" ON "Delivery"("sellerId", "deliveryDate");
CREATE INDEX "Delivery_riderId_deliveryDate_idx" ON "Delivery"("riderId", "deliveryDate");
CREATE INDEX "Delivery_batchJobId_idx" ON "Delivery"("batchJobId");

-- CreateIndex: PlatformFeeLedgerEntry
CREATE INDEX "PlatformFeeLedgerEntry_deliveryId_idx" ON "PlatformFeeLedgerEntry"("deliveryId");
CREATE INDEX "PlatformFeeLedgerEntry_batchJobId_idx" ON "PlatformFeeLedgerEntry"("batchJobId");

-- AddForeignKey
ALTER TABLE "BatchJob" ADD CONSTRAINT "BatchJob_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_batchJobId_fkey" FOREIGN KEY ("batchJobId") REFERENCES "BatchJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PlatformFeeLedgerEntry" ADD CONSTRAINT "PlatformFeeLedgerEntry_batchJobId_fkey" FOREIGN KEY ("batchJobId") REFERENCES "BatchJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SellerWallet" ADD CONSTRAINT "SellerWallet_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
