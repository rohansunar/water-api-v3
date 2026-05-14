import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/admin/admin-password.util';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

function phoneFrom(base: bigint, offset: bigint): string {
  return (base + offset).toString();
}

function mulberry32(seed: number): () => number {
  return () => {
    // https://stackoverflow.com/a/47593316
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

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

  const sellers = [
    {
      phone: '9832012345',
      email: 'demo.seller@example.com',
      businessName: 'Demo Water Supplier',
      ownerName: 'Demo Owner',
      country: 'IN',
    },
    {
      phone: '9832012346',
      email: 'seller01@example.com',
      businessName: 'AquaFresh Supplies',
      ownerName: 'Amit Kumar',
      country: 'IN',
    },
    {
      phone: '9832012347',
      email: 'seller02@example.com',
      businessName: 'BlueDrop Water Co.',
      ownerName: 'Neha Gupta',
      country: 'IN',
    },
    {
      phone: '9832012348',
      email: 'seller03@example.com',
      businessName: 'Crystal Jar Delivery',
      ownerName: 'Rohit Singh',
      country: 'IN',
    },
    {
      phone: '9832012349',
      email: 'seller04@example.com',
      businessName: 'PureSpring Distributors',
      ownerName: 'Priya Nair',
      country: 'IN',
    },
    {
      phone: '9832012350',
      email: 'seller05@example.com',
      businessName: 'MountainMist Water',
      ownerName: 'Sanjay Verma',
      country: 'IN',
    },
    {
      phone: '9832012351',
      email: 'seller06@example.com',
      businessName: 'HydraHome Services',
      ownerName: 'Ananya Rao',
      country: 'IN',
    },
    {
      phone: '9832012352',
      email: 'seller07@example.com',
      businessName: 'CityClear Water',
      ownerName: 'Vikram Joshi',
      country: 'IN',
    },
    {
      phone: '9832012353',
      email: 'seller08@example.com',
      businessName: 'JarJet Delivery',
      ownerName: 'Sneha Kapoor',
      country: 'IN',
    },
    {
      phone: '9832012354',
      email: 'seller09@example.com',
      businessName: 'SilverStream Supplies',
      ownerName: 'Karan Mehta',
      country: 'IN',
    },
  ] as const;

  const sellerProducts = [
    { name: 'Stand', price: '150.00' },
    { name: 'Empty 20L Jar', price: '250.00' },
    { name: 'Water Tap', price: '30.00' },
    { name: 'Jar Handle', price: '60.00' },
    { name: 'Jar Cap (Pack of 10)', price: '90.00' },
    { name: 'Cleaning Brush', price: '120.00' },
    { name: 'Spout Adapter', price: '45.00' },
    { name: 'Dispenser Pump', price: '350.00' },
    { name: 'Wall Mount Bracket', price: '200.00' },
    { name: 'Leak-Proof Ring', price: '25.00' },
  ] as const;

  const phoneBase = BigInt('9000000000');
  const areasPerSeller = 10;
  const customersPerArea = 300;

  for (let sellerIndex = 0; sellerIndex < sellers.length; sellerIndex++) {
    const s = sellers[sellerIndex];
    // eslint-disable-next-line no-console
    console.log(`[seed] seller ${sellerIndex + 1}/${sellers.length}: ${s.phone} ${s.businessName}`);

    const seller = await prisma.seller.upsert({
      where: { phone: s.phone },
      update: {
        email: s.email,
        businessName: s.businessName,
        ownerName: s.ownerName,
        country: s.country,
        isActive: true,
      },
      create: {
        phone: s.phone,
        email: s.email,
        businessName: s.businessName,
        ownerName: s.ownerName,
        country: s.country,
        isActive: true,
      },
    });

    for (const product of sellerProducts) {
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

    for (let areaIndex = 0; areaIndex < areasPerSeller; areaIndex++) {
      const deliveryDayAndAreaName = `AREA_${String(sellerIndex + 1).padStart(2, '0')}_${String(
        areaIndex + 1,
      ).padStart(2, '0')}`;

      const deliveryDayAndArea = await prisma.deliveryDayAndArea.upsert({
        where: {
          sellerId_name: {
            sellerId: seller.id,
            name: deliveryDayAndAreaName,
          },
        },
        update: { isActive: true },
        create: {
          sellerId: seller.id,
          name: deliveryDayAndAreaName,
          isActive: true,
        },
      });

      // eslint-disable-next-line no-console
      console.log(`[seed]   area ${areaIndex + 1}/${areasPerSeller}: ${deliveryDayAndAreaName}`);

      const rnd = mulberry32(1000 + sellerIndex * 100 + areaIndex);
      const customerPhones: string[] = [];
      const candidateCustomers: Prisma.CustomerCreateManyInput[] = [];

      for (let i = 0; i < customersPerArea; i++) {
        const customerNumber = i + 1;
        // Keep phones deterministic & unique per seller+area+index
        const phoneOffset = BigInt(sellerIndex * 1_000_000 + areaIndex * 10_000 + customerNumber);
        const phone = phoneFrom(phoneBase, phoneOffset);
        customerPhones.push(phone);

        const defaultQuantity = 1;
        const jarBalance = Math.floor(rnd() * 3); // 0..2
        const balance = new Prisma.Decimal('0.00');
        const pricePerJar = new Prisma.Decimal('30.00');

        candidateCustomers.push({
          sellerId: seller.id,
          name: `Customer ${String(customerNumber).padStart(3, '0')} (${deliveryDayAndAreaName})`,
          phone,
          address: `House ${customerNumber}, ${deliveryDayAndAreaName}`,
          defaultQuantity,
          pricePerJar,
          deliveryDayAndAreaId: deliveryDayAndArea.id,
          jarBalance,
          balance,
          isActive: true,
        });
      }

      // Avoid duplicates without requiring a DB unique constraint:
      // 1) query existing phones for this seller+area batch
      // 2) insert only missing records
      const existing = await prisma.customer.findMany({
        where: { sellerId: seller.id, phone: { in: customerPhones } },
        select: { phone: true },
      });
      const existingPhones = new Set(existing.map((e) => e.phone));
      const missing = candidateCustomers.filter((c) => !existingPhones.has(c.phone));

      if (existing.length > 0) {
        await prisma.customer.updateMany({
          where: { sellerId: seller.id, phone: { in: existing.map((e) => e.phone) } },
          data: { pricePerJar: new Prisma.Decimal('30.00') },
        });
      }

      const batches = chunk(missing, 500);
      for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        const batch = batches[batchIndex];
        if (batch.length === 0) continue;
        await prisma.customer.createMany({ data: batch });
        // eslint-disable-next-line no-console
        console.log(
          `[seed]     customers: inserted ${batch.length} (batch ${batchIndex + 1}/${batches.length})`,
        );
      }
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

  const insertedSellers = await prisma.seller.count({
    where: { phone: { in: sellers.map((s) => s.phone) } },
  });
  const insertedAreas = await prisma.deliveryDayAndArea.count({
    where: { seller: { phone: { in: sellers.map((s) => s.phone) } } },
  });
  const insertedCustomers = await prisma.customer.count({
    where: { seller: { phone: { in: sellers.map((s) => s.phone) } } },
  });
  const insertedProducts = await prisma.product.count({
    where: { seller: { phone: { in: sellers.map((s) => s.phone) } } },
  });

  // eslint-disable-next-line no-console
  console.log(
    `Seeded admin=${admin.username}, sellers=${insertedSellers}, areas=${insertedAreas}, customers=${insertedCustomers}, products=${insertedProducts}, platformFeePct=5%, whatsappFee=1500`,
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
