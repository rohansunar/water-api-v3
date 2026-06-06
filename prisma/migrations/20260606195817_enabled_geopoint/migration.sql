/*
  Warnings:

  - You are about to drop the column `getpoint` on the `Customer` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "idx_customer_addresses_geo";

-- AlterTable
ALTER TABLE "Customer" DROP COLUMN "getpoint",
ADD COLUMN     "geopoint" geography(Point,4326);
