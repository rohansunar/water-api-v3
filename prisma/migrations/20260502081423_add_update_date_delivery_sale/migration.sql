-- DropIndex
DROP INDEX "Delivery_customerId_date_key";

-- AlterTable
ALTER TABLE "Delivery" ALTER COLUMN "date" SET DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "date" SET DATA TYPE TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ProductSale" ALTER COLUMN "date" SET DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "date" SET DATA TYPE TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Delivery_customerId_date_idx" ON "Delivery"("customerId", "date");
