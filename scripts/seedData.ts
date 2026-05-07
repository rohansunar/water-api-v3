import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/admin/admin-password.util';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set (required to run seed).');
  }

  await prisma.$connect();

  const desiredPlatformFeePct = new Prisma.Decimal(5);
  const desiredWhatsappMonthlyFee = new Prisma.Decimal(1500);

  const adminUsername = process.env.SEED_ADMIN_USERNAME ?? 'admin';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'admin@12345';
  const admin = await prisma.admin.upsert({
    where: { username: adminUsername },
    update: { isActive: true },
    create: {
      username: adminUsername,
      passwordHash: hashPassword(adminPassword),
      name: 'Default Admin',
      isActive: true,
    },
  });

  const seller = await prisma.seller.upsert({
    where: { phone: '9832012345' },
    update: {
      businessName: 'Demo Water Supplier',
      ownerName: 'Demo Owner',
      isActive: true,
    },
    create: {
      phone: '9832012345',
      email: 'demo.seller@example.com',
      businessName: 'Demo Water Supplier',
      ownerName: 'Demo Owner',
      country: 'IN',
      isActive: true,
    },
  });

  const products = [
    { name: 'Stand', price: '150.00' },
    { name: 'Empty 20 Jar', price: '250.00' },
    { name: 'Water Tap', price: '30.00' },
  ] as const;

  for (const product of products) {
    const updated = await prisma.product.updateMany({
      where: { sellerId: seller.id, name: product.name },
      data: {
        price: new Prisma.Decimal(product.price),
        isActive: true,
      },
    });
    if (updated.count === 0) {
      await prisma.product.create({
        data: {
          sellerId: seller.id,
          name: product.name,
          price: new Prisma.Decimal(product.price),
          isActive: true,
        },
      });
    }
  }

  const customers = [
    {
      name: 'Aarav Sharma',
      phone: '9000000001',
      address: '12 MG Road, Bengaluru',
      defaultQuantity: 2,
      pricePerJar: '30.00',
      deliveryDayAndAreaName: 'MON',
      jarBalance: 0,
      balance: '0.00',
    },
    {
      name: 'Diya Patel',
      phone: '9000000002',
      address: '22 Ring Road, Ahmedabad',
      defaultQuantity: 2,
      pricePerJar: '30.00',
      deliveryDayAndAreaName: 'TUE',
      jarBalance: 0,
      balance: '0.00',
    },
    {
      name: 'Kabir Singh',
      phone: '9000000003',
      address: '5 Civil Lines, Jaipur',
      defaultQuantity: 3,
      pricePerJar: '30.00',
      deliveryDayAndAreaName: 'WED',
      jarBalance: 0,
      balance: '0.00',
    },
    {
      name: 'Meera Iyer',
      phone: '9000000004',
      address: '7 Anna Nagar, Chennai',
      defaultQuantity: 1,
      pricePerJar: '30.00',
      deliveryDayAndAreaName: 'THU',
      jarBalance: 0,
      balance: '0.00',
    },
    {
      name: 'Rahul Verma',
      phone: '9000000005',
      address: '19 Park Street, Kolkata',
      defaultQuantity: 2,
      pricePerJar: '30.00',
      deliveryDayAndAreaName: 'FRI',
      jarBalance: 0,
      balance: '0.00',
    },
  ] as const;

  for (const customer of customers) {
    const deliveryDayAndArea = await prisma.deliveryDayAndArea.upsert({
      where: {
        sellerId_name: {
          sellerId: seller.id,
          name: customer.deliveryDayAndAreaName,
        },
      },
      update: { isActive: true },
      create: {
        sellerId: seller.id,
        name: customer.deliveryDayAndAreaName,
        isActive: true,
      },
    });

    const updated = await prisma.customer.updateMany({
      where: { sellerId: seller.id, phone: customer.phone },
      data: {
        name: customer.name,
        address: customer.address,
        defaultQuantity: customer.defaultQuantity,
        pricePerJar: new Prisma.Decimal(customer.pricePerJar),
        deliveryDayAndAreaId: deliveryDayAndArea.id,
        jarBalance: customer.jarBalance,
        balance: new Prisma.Decimal(customer.balance),
        isActive: true,
      },
    });
    if (updated.count === 0) {
      await prisma.customer.create({
        data: {
          sellerId: seller.id,
          name: customer.name,
          phone: customer.phone,
          address: customer.address,
          defaultQuantity: customer.defaultQuantity,
          pricePerJar: new Prisma.Decimal(customer.pricePerJar),
          deliveryDayAndAreaId: deliveryDayAndArea.id,
          jarBalance: customer.jarBalance,
          balance: new Prisma.Decimal(customer.balance),
          isActive: true,
        },
      });
    }
  }

  const currentPlatformFee = await prisma.platformFee.findFirst({
    where: { isActive: true },
    orderBy: { effectiveFrom: 'desc' },
  });

  const platformFeeAlreadySet =
    currentPlatformFee?.deliveryFeePct?.equals(desiredPlatformFeePct) &&
    currentPlatformFee?.saleFeePct?.equals(desiredPlatformFeePct) &&
    currentPlatformFee?.whatsappFee?.equals(desiredWhatsappMonthlyFee);

  if (!platformFeeAlreadySet) {
    await prisma.$transaction(async (tx) => {
      await tx.platformFee.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });
      await tx.platformFee.create({
        data: {
          deliveryFeePct: desiredPlatformFeePct,
          saleFeePct: desiredPlatformFeePct,
          whatsappFee: desiredWhatsappMonthlyFee,
          isActive: true,
          effectiveFrom: new Date(),
        },
      });
    });
  }

  const insertedCustomers = await prisma.customer.count({
    where: { sellerId: seller.id, phone: { in: customers.map((c) => c.phone) } },
  });
  const insertedProducts = await prisma.product.count({
    where: { sellerId: seller.id, name: { in: products.map((p) => p.name) } },
  });

  // eslint-disable-next-line no-console
  console.log(
    `Seeded admin=${admin.username}, seller=${seller.phone}, customers=${insertedCustomers}, products=${insertedProducts}, platformFeePct=5%, whatsappFee=1500`,
  );
}

main()
  .catch((err) => {
    if (err?.code === 'EAI_AGAIN' || String(err?.message ?? '').includes('getaddrinfo')) {
      // eslint-disable-next-line no-console
      console.error(
        'Seed failed due to database host resolution/network issue. Check DATABASE_URL and connectivity.',
      );
    }
    // eslint-disable-next-line no-console
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
