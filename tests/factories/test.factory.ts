import type { Prisma } from '@prisma/client';

let customerCounter = 0;
let sellerCounter = 0;

export async function createTestSeller(
  overrides?: Partial<Prisma.SellerCreateInput>,
) {
  const { PrismaClient } = await import('@prisma/client');
  const { PrismaPg } = await import('@prisma/adapter-pg');
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: getTestDbUrl() }),
  });
  sellerCounter++;
  return prisma.seller.create({
    data: {
      phone: `+91999${String(sellerCounter).padStart(6, '0')}`,
      businessName: `Test Business ${sellerCounter}`,
      ownerName: `Owner ${sellerCounter}`,
      ...overrides,
    },
  });
}

export async function createTestCustomer(args: {
  sellerId: string;
  deliveryDayAndAreaId?: string;
  overrides?: Partial<Prisma.CustomerCreateInput>;
}) {
  const { PrismaClient } = await import('@prisma/client');
  const { PrismaPg } = await import('@prisma/adapter-pg');
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: getTestDbUrl() }),
  });
  customerCounter++;
  return prisma.customer.create({
    data: {
      seller: { connect: { id: args.sellerId } },
      name: `Customer ${customerCounter}`,
      phone: `+91888${String(customerCounter).padStart(6, '0')}`,
      ...(args.deliveryDayAndAreaId && {
        deliveryDayAndArea: { connect: { id: args.deliveryDayAndAreaId } },
      }),
      ...args.overrides,
    },
  });
}

export async function createTestArea(args: {
  sellerId: string;
  name?: string;
  codePrefix?: string | null;
}) {
  const { PrismaClient } = await import('@prisma/client');
  const { PrismaPg } = await import('@prisma/adapter-pg');
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: getTestDbUrl() }),
  });
  return prisma.deliveryDayAndArea.create({
    data: {
      seller: { connect: { id: args.sellerId } },
      name: args.name ?? `Area ${Date.now()}`,
      codePrefix: args.codePrefix ?? null,
    },
  });
}

function getTestDbUrl(): string {
  return (
    process.env.TEST_DATABASE_URL ??
    'postgresql://test_user:test_password@localhost:5433/water_v3_test'
  );
}
