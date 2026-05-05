/*
  Warnings:

  - Added the required column `periodFrom` to the `Invoice` table without a default value. This is not possible if the table is not empty.
  - Added the required column `periodTo` to the `Invoice` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "periodFrom" DATE NOT NULL,
ADD COLUMN     "periodTo" DATE NOT NULL;
