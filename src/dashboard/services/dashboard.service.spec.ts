import { DashboardService } from './dashboard.service';

describe('DashboardService date ranges', () => {
  function makeSut() {
    const prisma = {
      delivery: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      sale: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      payment: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      customer: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { jarBalance: 0 } }),
      },
      deliveryDayAndArea: {
        count: jest.fn().mockResolvedValue(5),
      },
    } as any;

    const sut = new DashboardService(prisma);
    return { sut, prisma };
  }

  it('filters q.date as start-of-day..next-day (UTC)', async () => {
    const { sut, prisma } = makeSut();

    await sut.summary('seller-1', { date: '2026-05-11' });

    expect(prisma.delivery.findMany).toHaveBeenCalledWith({
      where: {
        sellerId: 'seller-1',
        deliveryDate: {
          gte: new Date(Date.UTC(2026, 4, 11)),
          lt: new Date(Date.UTC(2026, 4, 12)),
        },
      },
    });
    expect(prisma.sale.findMany).toHaveBeenCalled();
    expect(prisma.payment.findMany).toHaveBeenCalled();
    expect(prisma.customer.aggregate).toHaveBeenCalledWith({
      where: { sellerId: 'seller-1' },
      _sum: { jarBalance: true },
    });
    expect(prisma.deliveryDayAndArea.count).toHaveBeenCalledWith({
      where: { sellerId: 'seller-1', isActive: true },
    });
  });

  it('treats q.to as inclusive day by using lt next-day-start (UTC)', async () => {
    const { sut, prisma } = makeSut();

    await sut.summary('seller-1', { from: '2026-05-01', to: '2026-05-11' });

    expect(prisma.delivery.findMany).toHaveBeenCalledWith({
      where: {
        sellerId: 'seller-1',
        deliveryDate: {
          gte: new Date(Date.UTC(2026, 4, 1)),
          lt: new Date(Date.UTC(2026, 4, 12)),
        },
      },
    });
    expect(prisma.deliveryDayAndArea.count).toHaveBeenCalledWith({
      where: { sellerId: 'seller-1', isActive: true },
    });
  });

  it('defaults to today start..tomorrow start (UTC)', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-05-11T18:00:00Z'));
    const { sut, prisma } = makeSut();

    await sut.summary('seller-1', {});

    expect(prisma.delivery.findMany).toHaveBeenCalledWith({
      where: {
        sellerId: 'seller-1',
        deliveryDate: {
          gte: new Date(Date.UTC(2026, 4, 11)),
          lt: new Date(Date.UTC(2026, 4, 12)),
        },
      },
    });

    expect(prisma.deliveryDayAndArea.count).toHaveBeenCalledWith({
      where: { sellerId: 'seller-1', isActive: true },
    });

    jest.useRealTimers();
  });
});
