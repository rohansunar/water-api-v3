import { CustomerService } from './customer.service';
import type { PrismaService } from '../../prisma/services/prisma.service';

describe('CustomerService', () => {
  const makeSut = (seed?: { total?: number; data?: unknown[] }) => {
    const prisma = {
      customer: {
        findMany: jest.fn().mockResolvedValue(seed?.data ?? []),
        count: jest.fn().mockResolvedValue(seed?.total ?? 0),
      },
      $transaction: jest.fn(async (promises: Promise<unknown>[]) =>
        Promise.all(promises),
      ),
    } as unknown as PrismaService;

    const sut = new CustomerService(prisma);
    return { sut, prisma };
  };

  it('treats query.skip as a 1-based page number when applying Prisma skip/take', async () => {
    const mockCustomer = {
      id: 'c1',
      sellerId: 's1',
      name: 'A',
      nameLocal: null,
      phone: '+911234567890',
      defaultQuantity: 1,
      pricePerJar: '30.00',
      jarBalance: 0,
      balance: '0.00',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      deliveryDayAndArea: { name: 'Mon - Area' },
    };
    const { sut, prisma } = makeSut({ total: 3000, data: [mockCustomer] });

    await sut.list('s1', { limit: 20, skip: 150 });

    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 2980, take: 20 }),
    );
  });

  it('returns hasMore=false when the requested page is beyond the end', async () => {
    const { sut } = makeSut({ total: 3000, data: [] });

    const res = await sut.list('s1', { limit: 20, skip: 151 });

    expect(res.data).toEqual([]);
    expect(res.hasMore).toBe(false);
  });

  it('filters by deliveryDayAndAreaId when provided', async () => {
    const { sut, prisma } = makeSut({ total: 0, data: [] });
    const deliveryDayAndAreaId = '5b22aaaa-bbbb-cccc-dddd-eeeeffff0000';

    await sut.list('s1', { deliveryDayAndAreaId });

    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          sellerId: 's1',
          deliveryDayAndAreaId,
        }),
      }),
    );
    expect(prisma.customer.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        sellerId: 's1',
        deliveryDayAndAreaId,
      }),
    });
  });

  it('omits deliveryDayAndAreaId from where clause when not provided', async () => {
    const { sut, prisma } = makeSut({ total: 0, data: [] });

    await sut.list('s1', {});

    const call = (prisma.customer.findMany as jest.Mock).mock.calls[0][0];
    expect(call.where.deliveryDayAndAreaId).toBeUndefined();
  });
});
