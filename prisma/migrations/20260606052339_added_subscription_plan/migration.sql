-- CreateEnum
CREATE TYPE "WalletTransactionType" AS ENUM ('TOP_UP', 'SUBSCRIPTION_DEDUCTION', 'WHATSAPP_DEDUCTION', 'ADMIN_ADJUSTMENT', 'REFUND');

-- CreateEnum
CREATE TYPE "WhatsAppMessageStatus" AS ENUM ('PENDING', 'SENT', 'CHARGED', 'SENT_BUT_UNPAID', 'FAILED', 'DELIVERED', 'DELIVERED_BUT_FAILED');

-- CreateEnum
CREATE TYPE "WhatsAppMessageKind" AS ENUM ('DELIVERY', 'SALE', 'INVOICE', 'OTP', 'NOTIFICATION', 'OTHER');

-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "whatsappMessageId" TEXT,
ADD COLUMN     "whatsappSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "whatsappMessageId" TEXT;

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "whatsappMessageId" TEXT,
ADD COLUMN     "whatsappSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SubscriptionPlan" ADD COLUMN     "canAccessWhatsApp" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "WalletTransaction" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "type" "WalletTransactionType" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "balanceBefore" DECIMAL(14,2) NOT NULL,
    "balanceAfter" DECIMAL(14,2) NOT NULL,
    "sellerSubscriptionId" TEXT,
    "whatsAppMessageLogId" TEXT,
    "reference" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppMessageLog" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "kind" "WhatsAppMessageKind" NOT NULL,
    "status" "WhatsAppMessageStatus" NOT NULL,
    "recipient" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "idempotencyKey" TEXT,
    "chargedAmount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "walletBalanceBefore" DECIMAL(14,2),
    "walletBalanceAfter" DECIMAL(14,2),
    "walletTransactionId" TEXT,
    "relatedDeliveryId" TEXT,
    "relatedSaleId" TEXT,
    "relatedInvoiceId" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "WhatsAppMessageLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppRate" (
    "id" TEXT NOT NULL,
    "kind" "WhatsAppMessageKind" NOT NULL,
    "pricePerMsg" DECIMAL(10,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WalletTransaction_sellerId_createdAt_idx" ON "WalletTransaction"("sellerId", "createdAt");

-- CreateIndex
CREATE INDEX "WalletTransaction_sellerId_type_createdAt_idx" ON "WalletTransaction"("sellerId", "type", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppMessageLog_idempotencyKey_key" ON "WhatsAppMessageLog"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WhatsAppMessageLog_sellerId_createdAt_idx" ON "WhatsAppMessageLog"("sellerId", "createdAt");

-- CreateIndex
CREATE INDEX "WhatsAppMessageLog_sellerId_kind_createdAt_idx" ON "WhatsAppMessageLog"("sellerId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "WhatsAppMessageLog_sellerId_status_idx" ON "WhatsAppMessageLog"("sellerId", "status");

-- CreateIndex
CREATE INDEX "WhatsAppMessageLog_idempotencyKey_idx" ON "WhatsAppMessageLog"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WhatsAppRate_kind_isActive_effectiveFrom_idx" ON "WhatsAppRate"("kind", "isActive", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppMessageLog" ADD CONSTRAINT "WhatsAppMessageLog_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
