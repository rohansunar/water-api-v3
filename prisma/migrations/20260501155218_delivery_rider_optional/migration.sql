-- DropForeignKey
ALTER TABLE "Delivery" DROP CONSTRAINT "Delivery_riderId_fkey";

-- AlterTable
ALTER TABLE "Delivery" ALTER COLUMN "riderId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "Rider"("id") ON DELETE SET NULL ON UPDATE CASCADE;
