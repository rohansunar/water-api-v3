-- CreateEnum
CREATE TYPE "AuditEntityType" AS ENUM ('DELIVERY', 'SALE');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CREATED', 'UPDATED', 'DELETED');

-- CreateEnum
CREATE TYPE "AuditActorRole" AS ENUM ('SELLER', 'ADMIN');

-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "platformFeeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "platformFeePct" DECIMAL(5,2) NOT NULL DEFAULT 0.00;

-- AlterTable
ALTER TABLE "ProductSale" ADD COLUMN     "platformFeeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "platformFeePct" DECIMAL(5,2) NOT NULL DEFAULT 0.00;

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "entityType" "AuditEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" "AuditAction" NOT NULL,
    "actorRole" "AuditActorRole" NOT NULL,
    "actorId" TEXT NOT NULL,
    "snapshot" JSONB,
    "changes" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformFee" (
    "id" TEXT NOT NULL,
    "deliveryFeePct" DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    "saleFeePct" DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    "whatsappMonthlyFee" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformFee_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_sellerId_createdAt_idx" ON "AuditLog"("sellerId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_sellerId_entityType_createdAt_idx" ON "AuditLog"("sellerId", "entityType", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "PlatformFee_isActive_effectiveFrom_idx" ON "PlatformFee"("isActive", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
