/*
  Warnings:

  - You are about to drop the column `expiryDate` on the `Seller` table. All the data in the column will be lost.
  - You are about to drop the column `planType` on the `Seller` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "SubscriptionBillingCycle" AS ENUM ('MONTHLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SubscriptionPlanType" AS ENUM ('TRIAL', 'GROWTH', 'ENTERPRISE');

-- AlterTable
ALTER TABLE "Seller" DROP COLUMN "expiryDate",
DROP COLUMN "planType";

-- CreateTable
CREATE TABLE "SellerSubscription" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "subscriptionPlanId" TEXT NOT NULL,
    "billingCycle" "SubscriptionBillingCycle" NOT NULL DEFAULT 'MONTHLY',
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'TRIALING',
    "currentPeriodStart" TIMESTAMP(3) NOT NULL,
    "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
    "priceAtRenewal" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "autoRenew" BOOLEAN NOT NULL DEFAULT true,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellerSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionPlan" (
    "id" TEXT NOT NULL,
    "planType" "SubscriptionPlanType" NOT NULL,
    "displayName" TEXT NOT NULL,
    "monthlyPrice" DECIMAL(10,2) NOT NULL,
    "yearlyPrice" DECIMAL(10,2) NOT NULL,
    "customerLimit" INTEGER NOT NULL,
    "canAccessRiderApp" BOOLEAN NOT NULL DEFAULT false,
    "canAccessAccounts" BOOLEAN NOT NULL DEFAULT false,
    "canAccessStock" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SellerSubscription_sellerId_status_idx" ON "SellerSubscription"("sellerId", "status");

-- CreateIndex
CREATE INDEX "SellerSubscription_currentPeriodEnd_status_idx" ON "SellerSubscription"("currentPeriodEnd", "status");

-- CreateIndex
CREATE INDEX "SubscriptionPlan_isActive_effectiveFrom_idx" ON "SubscriptionPlan"("isActive", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPlan_planType_effectiveFrom_key" ON "SubscriptionPlan"("planType", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "SellerSubscription" ADD CONSTRAINT "SellerSubscription_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerSubscription" ADD CONSTRAINT "SellerSubscription_subscriptionPlanId_fkey" FOREIGN KEY ("subscriptionPlanId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
