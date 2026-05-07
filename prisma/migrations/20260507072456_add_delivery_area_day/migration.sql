/*
  Warnings:

  - You are about to drop the column `deliveryDay` on the `Customer` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "Customer_sellerId_deliveryDay_routeOrder_idx";

-- AlterTable
ALTER TABLE "Customer" DROP COLUMN "deliveryDay",
ADD COLUMN     "deliveryDayId" TEXT;

-- CreateTable
CREATE TABLE "DeliveryDayAndArea" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryDayAndArea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeliveryDayAndArea_sellerId_isActive_idx" ON "DeliveryDayAndArea"("sellerId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryDayAndArea_sellerId_name_key" ON "DeliveryDayAndArea"("sellerId", "name");

-- CreateIndex
CREATE INDEX "Customer_sellerId_deliveryDayId_routeOrder_idx" ON "Customer"("sellerId", "deliveryDayId", "routeOrder");

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_deliveryDayId_fkey" FOREIGN KEY ("deliveryDayId") REFERENCES "DeliveryDayAndArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryDayAndArea" ADD CONSTRAINT "DeliveryDayAndArea_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
