/*
  Warnings:

  - You are about to drop the column `getpoint` on the `Customer` table. All the data in the column will be lost.
  - Added the required column `geopoint` to the `Customer` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "idx_customer_addresses_geo";

-- AlterTable
ALTER TABLE "Customer" DROP COLUMN "getpoint",
ADD COLUMN     "geopoint" geography(Point,4326) NOT NULL;
