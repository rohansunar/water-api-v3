-- AlterTable
ALTER TABLE "Seller" ADD COLUMN     "sellerCode" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Seller_sellerCode_key" ON "Seller"("sellerCode");
