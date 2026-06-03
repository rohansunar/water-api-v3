import { Prisma } from '@prisma/client';
import type { PrismaService } from 'src/prisma/services/prisma.service';
import { WeeklyDeliveryPdfService } from 'src/delivery/services/weekly-delivery-pdf.service';

describe('WeeklyDeliveryPdfService', () => {
  it('generates a PDF buffer', async () => {
    const prisma = {
      deliveryDayAndArea: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'a1', name: 'Mon - Area' }),
      },
      customer: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'c1',
            customerCode: 'P0001',
            name: 'Ramesh',
            nameLocal: 'रामेश',
            balance: new Prisma.Decimal('12.50'),
          },
        ]),
      },
      delivery: {
        findMany: jest.fn().mockResolvedValue([
          {
            customerId: 'c1',
            deliveryDate: new Date('2026-05-24T00:00:00.000Z'), // Sunday (UTC)
            quantity: 2,
            emptyReturned: 1,
          },
        ]),
      },
    } as unknown as PrismaService;

    const sut = new WeeklyDeliveryPdfService(prisma);
    const buf = await sut.generate(
      'seller-1',
      { deliveryDayAndAreaId: 'a1' },
      new Date('2026-05-25T12:00:00.000Z'),
    );

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(100);
    // PDF files begin with "%PDF-".
    expect(buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
