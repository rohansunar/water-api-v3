/*
  Warnings:

  - You are about to drop the column `deliveryDayId` on the `Customer` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "Customer" DROP CONSTRAINT "Customer_deliveryDayId_fkey";

-- DropIndex
DROP INDEX "Customer_sellerId_deliveryDayId_routeOrder_idx";

-- AlterTable
ALTER TABLE "Customer" DROP COLUMN "deliveryDayId",
ADD COLUMN     "deliveryDayAndAreaId" TEXT;

-- CreateIndex
CREATE INDEX "Customer_sellerId_deliveryDayAndAreaId_routeOrder_idx" ON "Customer"("sellerId", "deliveryDayAndAreaId", "routeOrder");

-- CreateIndex
CREATE INDEX "Customer_sellerId_isActive_idx" ON "Customer"("sellerId", "isActive");

-- CreateIndex
CREATE INDEX "Customer_sellerId_phone_idx" ON "Customer"("sellerId", "phone");

-- CreateIndex
CREATE INDEX "Customer_sellerId_name_idx" ON "Customer"("sellerId", "name");

-- CreateIndex
CREATE INDEX "Customer_sellerId_nameLocal_idx" ON "Customer"("sellerId", "nameLocal");

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_deliveryDayAndAreaId_fkey" FOREIGN KEY ("deliveryDayAndAreaId") REFERENCES "DeliveryDayAndArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
