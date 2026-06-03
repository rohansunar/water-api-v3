import { PrismaClient, Decimal } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { cleanDatabase } from '../helpers/prisma-cleanup';
import {
  createTestSeller,
  createTestCustomer,
  createTestArea,
} from '../factories/test.factory';

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://test_user:test_password@localhost:5433/water_v3_test';

describe('Delivery Database Integration', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.NODE_ENV = 'test';
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }),
    });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase(prisma);
  });

  describe('Delivery CRUD operations', () => {
    it('should create a delivery record for a customer', async () => {
      const seller = await createTestSeller();
      const area = await createTestArea({
        sellerId: seller.id,
        name: 'Test Area',
      });
      const customer = await createTestCustomer({
        sellerId: seller.id,
        deliveryDayAndAreaId: area.id,
      });

      const delivery = await prisma.delivery.create({
        data: {
          sellerId: seller.id,
          customerId: customer.id,
          quantity: 10,
          emptyReturned: 8,
          unitPrice: new Decimal(30),
        },
      });

      expect(delivery.id).toBeDefined();
      expect(delivery.customerId).toBe(customer.id);
    });

    it('should enforce unique constraint on customerId + deliveryDate', async () => {
      const seller = await createTestSeller();
      const customer = await createTestCustomer({ sellerId: seller.id });

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      await prisma.delivery.create({
        data: {
          sellerId: seller.id,
          customerId: customer.id,
          quantity: 10,
          unitPrice: new Decimal(30),
          deliveryDate: today,
        },
      });

      await expect(
        prisma.delivery.create({
          data: {
            sellerId: seller.id,
            customerId: customer.id,
            quantity: 5,
            unitPrice: new Decimal(30),
            deliveryDate: today,
          },
        }),
      ).rejects.toThrow();
    });
  });
});
