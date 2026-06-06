import { PrismaClient, WhatsAppMessageKind } from '@prisma/client';
import { Prisma } from '@prisma/client';

/**
 * Seed Default WhatsApp Rates
 * Creates initial pricing for all message kinds
 * 
 * Run with: npx ts-node scripts/seed-whatsapp-rates.ts
 */

const prisma = new PrismaClient();

// Default rate configuration
const DEFAULT_RATES = [
  {
    kind: WhatsAppMessageKind.DELIVERY,
    pricePerMsg: new Prisma.Decimal(30), // ₹1.50 per delivery notification
    isActive: true,
  },
  {
    kind: WhatsAppMessageKind.SALE,
    pricePerMsg: new Prisma.Decimal(.30), // ₹1.50 per sale notification
    isActive: true,
  },
  {
    kind: WhatsAppMessageKind.INVOICE,
    pricePerMsg: new Prisma.Decimal(1.00), // ₹2.00 per invoice message
    isActive: true,
  },
  {
    kind: WhatsAppMessageKind.OTP,
    pricePerMsg: new Prisma.Decimal(0.00), // Free - authentication OTPs don't charge wallet
    isActive: true,
  },
  {
    kind: WhatsAppMessageKind.NOTIFICATION,
    pricePerMsg: new Prisma.Decimal(.50), // ₹1.00 per general notification
    isActive: true,
  },
  {
    kind: WhatsAppMessageKind.OTHER,
    pricePerMsg: new Prisma.Decimal(.50), // ₹1.50 per other message
    isActive: true,
  },
];

async function main() {
  console.log('🚀 Seeding WhatsApp rates...\n');

  for (const rate of DEFAULT_RATES) {
    // Check if rate already exists for this kind
    const existing = await prisma.whatsAppRate.findFirst({
      where: {
        kind: rate.kind,
        isActive: true,
      },
    });

    if (existing) {
      console.log(`⏭️  Skipping ${rate.kind}: Active rate already exists (₹${existing.pricePerMsg})`);
      continue;
    }

    // Create new rate
    const created = await prisma.whatsAppRate.create({
      data: rate,
    });

    console.log(`✅ Created rate for ${created.kind}: ₹${created.pricePerMsg} per message`);
  }

  console.log('\n✨ WhatsApp rates seeded successfully!');
  
  // Display summary
  console.log('\n📊 Rate Summary:');
  console.log('─────────────────────────────────────');
  const allRates = await prisma.whatsAppRate.findMany({
    where: { isActive: true },
    orderBy: { kind: 'asc' },
  });

  for (const rate of allRates) {
    console.log(`${rate.kind.padEnd(15)} ₹${rate.pricePerMsg}`);
  }
  console.log('─────────────────────────────────────');
}

main()
  .catch((error) => {
    console.error('❌ Error seeding WhatsApp rates:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
