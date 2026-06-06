CREATE EXTENSION IF NOT EXISTS postgis;

-- Add geography column to customer_addresses
ALTER TABLE "Customer"
ADD COLUMN "getpoint" geography(Point, 4326);

-- Indexes (mandatory for performance)

CREATE INDEX idx_customer_addresses_geo
ON "Customer" USING GIST ("getpoint");