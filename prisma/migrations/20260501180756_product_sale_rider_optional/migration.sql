-- DropForeignKey
ALTER TABLE "ProductSale" DROP CONSTRAINT "ProductSale_riderId_fkey";

-- AlterTable
ALTER TABLE "ProductSale" ALTER COLUMN "riderId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "ProductSale" ADD CONSTRAINT "ProductSale_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "Rider"("id") ON DELETE SET NULL ON UPDATE CASCADE;
