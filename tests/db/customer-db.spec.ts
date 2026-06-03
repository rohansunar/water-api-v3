import { PrismaClient } from '@prisma/client';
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

describe('Customer Database Integration', () => {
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

  describe('Customer CRUD operations', () => {
    let sellerId: string;
    let areaId: string;

    beforeEach(async () => {
      await cleanDatabase(prisma);

      const seller = await createTestSeller();
      sellerId = seller.id;

      const area = await createTestArea({ sellerId, name: 'Test Area' });
      areaId = area.id;
    });

    it('should create a customer with valid data', async () => {
      const customer = await createTestCustomer({
        sellerId,
        deliveryDayAndAreaId: areaId,
        overrides: {
          name: 'Test Customer',
          phone: '+919876543210',
        },
      });

      expect(customer.id).toBeDefined();
      expect(customer.name).toBe('Test Customer');
      expect(customer.sellerId).toBe(sellerId);
    });

    it('should list customers for a seller', async () => {
      await createTestCustomer({ sellerId, deliveryDayAndAreaId: areaId });
      await createTestCustomer({ sellerId, deliveryDayAndAreaId: areaId });
      await createTestCustomer({ sellerId, deliveryDayAndAreaId: areaId });

      const customers = await prisma.customer.findMany({
        where: { sellerId },
        orderBy: { createdAt: 'desc' },
      });

      expect(customers).toHaveLength(3);
      expect(customers.every((c) => c.sellerId === sellerId)).toBe(true);
    });

    it('should update customer jar balance atomically', async () => {
      const customer = await createTestCustomer({
        sellerId,
        overrides: { jarBalance: 5 },
      });

      const beforeUpdate = await prisma.customer.findUnique({
        where: { id: customer.id },
        select: { jarBalance: true },
      });
      expect(beforeUpdate?.jarBalance).toBe(5);

      await prisma.customer.update({
        where: { id: customer.id },
        data: { jarBalance: { increment: 3 } },
      });

      const afterUpdate = await prisma.customer.findUnique({
        where: { id: customer.id },
        select: { jarBalance: true },
      });
      expect(afterUpdate?.jarBalance).toBe(8);
    });

    it('should filter customers by deliveryDayAndAreaId', async () => {
      const area2 = await createTestArea({ sellerId, name: 'Second Area' });

      await createTestCustomer({ sellerId, deliveryDayAndAreaId: areaId });
      await createTestCustomer({ sellerId, deliveryDayAndAreaId: areaId });
      await createTestCustomer({ sellerId, deliveryDayAndAreaId: area2.id });

      const result = await prisma.customer.findMany({
        where: { sellerId, deliveryDayAndAreaId: areaId },
        select: { id: true },
      });

      expect(result).toHaveLength(2);
    });
  });

  describe('DeliveryDayAndArea operations', () => {
    beforeEach(async () => {
      await cleanDatabase(prisma);
    });

    it('should create delivery day and area with codePrefix', async () => {
      const seller = await createTestSeller({ phone: '+918888888888' });

      const area = await createTestArea({
        sellerId: seller.id,
        name: 'Morning Route',
        codePrefix: 'M',
      });

      expect(area.id).toBeDefined();
      expect(area.codePrefix).toBe('M');
      expect(area.nextCustomerSeq).toBe(1);
    });

    it('should enforce unique constraint on sellerId + customerCode', async () => {
      const seller = await createTestSeller({ phone: '+917777777777' });

      await createTestCustomer({
        sellerId: seller.id,
        overrides: { customerCode: 'CUST001' },
      });

      await expect(
        createTestCustomer({
          sellerId: seller.id,
          overrides: { customerCode: 'CUST001' },
        }),
      ).rejects.toThrow();
    });
  });
});
