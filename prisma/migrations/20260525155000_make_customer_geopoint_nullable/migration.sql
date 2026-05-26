-- Customer.geopoint was introduced as NOT NULL, but Prisma cannot write the
-- PostGIS geography(Point,4326) column directly. We persist it via raw SQL in
-- dedicated endpoints and CSV import, so the column must be nullable at insert
-- time.

ALTER TABLE "Customer"
ALTER COLUMN "geopoint" DROP NOT NULL;

