/*
  Warnings:

  - You are about to drop the column `orgId` on the `CashCollection` table. All the data in the column will be lost.
  - You are about to drop the column `orgId` on the `Customer` table. All the data in the column will be lost.
  - You are about to drop the column `orgId` on the `Delivery` table. All the data in the column will be lost.
  - You are about to drop the column `orgId` on the `Invoice` table. All the data in the column will be lost.
  - You are about to drop the column `orgId` on the `Product` table. All the data in the column will be lost.
  - You are about to drop the column `orgId` on the `ProductSale` table. All the data in the column will be lost.
  - You are about to drop the column `orgId` on the `Rider` table. All the data in the column will be lost.
  - You are about to drop the column `name` on the `Seller` table. All the data in the column will be lost.
  - You are about to drop the column `orgId` on the `Seller` table. All the data in the column will be lost.
  - You are about to drop the `Organization` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[email]` on the table `Seller` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `sellerId` to the `CashCollection` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sellerId` to the `Customer` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sellerId` to the `Delivery` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sellerId` to the `Invoice` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sellerId` to the `Product` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sellerId` to the `ProductSale` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sellerId` to the `Rider` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "CashCollection" DROP CONSTRAINT "CashCollection_orgId_fkey";

-- DropForeignKey
ALTER TABLE "Customer" DROP CONSTRAINT "Customer_orgId_fkey";

-- DropForeignKey
ALTER TABLE "Delivery" DROP CONSTRAINT "Delivery_orgId_fkey";

-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_orgId_fkey";

-- DropForeignKey
ALTER TABLE "Product" DROP CONSTRAINT "Product_orgId_fkey";

-- DropForeignKey
ALTER TABLE "ProductSale" DROP CONSTRAINT "ProductSale_orgId_fkey";

-- DropForeignKey
ALTER TABLE "Rider" DROP CONSTRAINT "Rider_orgId_fkey";

-- DropForeignKey
ALTER TABLE "Seller" DROP CONSTRAINT "Seller_orgId_fkey";

-- DropIndex
DROP INDEX "CashCollection_orgId_date_idx";

-- DropIndex
DROP INDEX "Customer_orgId_deliveryDay_routeOrder_idx";

-- DropIndex
DROP INDEX "Delivery_orgId_date_idx";

-- DropIndex
DROP INDEX "Invoice_orgId_month_idx";

-- DropIndex
DROP INDEX "Product_orgId_isActive_idx";

-- DropIndex
DROP INDEX "ProductSale_orgId_date_idx";

-- AlterTable
ALTER TABLE "CashCollection" DROP COLUMN "orgId",
ADD COLUMN     "sellerId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Customer" DROP COLUMN "orgId",
ADD COLUMN     "sellerId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Delivery" DROP COLUMN "orgId",
ADD COLUMN     "sellerId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Invoice" DROP COLUMN "orgId",
ADD COLUMN     "sellerId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Product" DROP COLUMN "orgId",
ADD COLUMN     "sellerId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "ProductSale" DROP COLUMN "orgId",
ADD COLUMN     "sellerId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Rider" DROP COLUMN "orgId",
ADD COLUMN     "sellerId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Seller" DROP COLUMN "name",
DROP COLUMN "orgId",
ADD COLUMN     "address" TEXT,
ADD COLUMN     "businessName" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "expiryDate" TIMESTAMP(3),
ADD COLUMN     "fssaiNumber" TEXT,
ADD COLUMN     "gstNumber" TEXT,
ADD COLUMN     "ownerName" TEXT,
ADD COLUMN     "pincode" TEXT,
ADD COLUMN     "planType" TEXT NOT NULL DEFAULT 'TRIAL',
ADD COLUMN     "state" TEXT,
ADD COLUMN     "tradeLicense" TEXT;

-- DropTable
DROP TABLE "Organization";

-- CreateIndex
CREATE INDEX "CashCollection_sellerId_date_idx" ON "CashCollection"("sellerId", "date");

-- CreateIndex
CREATE INDEX "Customer_sellerId_deliveryDay_routeOrder_idx" ON "Customer"("sellerId", "deliveryDay", "routeOrder");

-- CreateIndex
CREATE INDEX "Delivery_sellerId_date_idx" ON "Delivery"("sellerId", "date");

-- CreateIndex
CREATE INDEX "Invoice_sellerId_month_idx" ON "Invoice"("sellerId", "month");

-- CreateIndex
CREATE INDEX "Product_sellerId_isActive_idx" ON "Product"("sellerId", "isActive");

-- CreateIndex
CREATE INDEX "ProductSale_sellerId_date_idx" ON "ProductSale"("sellerId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Seller_email_key" ON "Seller"("email");

-- AddForeignKey
ALTER TABLE "CashCollection" ADD CONSTRAINT "CashCollection_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductSale" ADD CONSTRAINT "ProductSale_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rider" ADD CONSTRAINT "Rider_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
