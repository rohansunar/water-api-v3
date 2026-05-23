import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DeliveryService } from './delivery.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import type { PlatformFeeService } from '../../platform-fee/services/platform-fee.service';
import type { PlatformFeeLedgerService } from '../../platform-fee/services/platform-fee-ledger.service';
import type { AuditLogService } from '../../audit-log/services/audit-log.service';

describe('DeliveryService', () => {
  const fixedNow = new Date('2026-05-13T10:00:00.000Z');

  const makeSut = (seed?: {
    customer?: unknown;
    existingDelivery?: unknown;
    createThrows?: unknown;
    jarProduct?: { id: string; price: Prisma.Decimal } | null;
  }) => {
    const productFindFirst = jest
      .fn()
      .mockResolvedValue(
        seed?.jarProduct === undefined
          ? { id: 'jar-1', price: new Prisma.Decimal('200.00') }
          : seed.jarProduct,
      );
    const saleCreate = jest
      .fn()
      .mockImplementation(async ({ data }: any) => ({ id: 'sale-1', ...data }));

    const prisma = {
      customer: {
        findFirst: jest.fn().mockResolvedValue(seed?.customer ?? null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      delivery: {
        findFirst: jest.fn().mockResolvedValue(seed?.existingDelivery ?? null),
        findMany: jest.fn().mockResolvedValue([]),
        create: seed?.createThrows
          ? jest.fn().mockRejectedValue(seed.createThrows)
          : jest.fn().mockImplementation(async ({ data }: any) => ({
              id: 'd1',
              sellerId: data.sellerId,
              customerId: data.customerId,
              riderId: data.riderId ?? null,
              batchJobId: null,
              deliveryDate: data.deliveryDate,
              quantity: data.quantity,
              emptyReturned: data.emptyReturned,
              isSkipped: data.isSkipped,
              unitPrice:
                data.unitPrice instanceof Prisma.Decimal
                  ? data.unitPrice
                  : new Prisma.Decimal(data.unitPrice),
              platformFeePct: data.platformFeePct,
              platformFeeAmount: data.platformFeeAmount,
              createdAt: fixedNow,
            })),
      },
      product: { findFirst: productFindFirst },
      sale: { create: saleCreate },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          delivery: {
            create: prisma.delivery.create as unknown as (
              args: unknown,
            ) => Promise<unknown>,
          },
          product: { findFirst: productFindFirst },
          sale: { create: saleCreate },
        }),
      ),
    } as unknown as PrismaService;

    const platformFee = {
      getActive: jest
        .fn()
        .mockResolvedValue({ deliveryFeePct: { toFixed: () => '0.00' } }),
      feeFor: jest.fn().mockReturnValue({ toFixed: () => '0.00' }),
    } as unknown as PlatformFeeService;

    const ledger = {
      recordDeliveryCharge: jest.fn(),
    } as unknown as PlatformFeeLedgerService;

    const auditLog = {
      record: jest.fn(),
      recordMany: jest.fn(),
    } as unknown as AuditLogService;

    const sut = new DeliveryService(prisma, platformFee, ledger, auditLog);
    return { sut, prisma };
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(fixedNow);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('rejects creating a second delivery for the same customer on the same date', async () => {
    const { sut, prisma } = makeSut({
      customer: {
        id: 'c1',
        sellerId: 's1',
        defaultQuantity: 1,
        pricePerJar: '30.00',
      },
      existingDelivery: { id: 'd-existing' },
    });

    await expect(
      sut.record('s1', { customerId: 'c1' } as any, { userId: 'u1' } as any),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  it('translates Prisma unique constraint errors into a user-friendly message', async () => {
    const { sut } = makeSut({
      customer: {
        id: 'c1',
        sellerId: 's1',
        defaultQuantity: 1,
        pricePerJar: '30.00',
      },
      existingDelivery: null,
      createThrows: { code: 'P2002' },
    });

    await expect(
      sut.record('s1', { customerId: 'c1' } as any, { userId: 'u1' } as any),
    ).rejects.toMatchObject({
      message: expect.stringContaining(
        'Delivery already recorded for 2026-05-13',
      ),
    });
  });

  it('supports recording a back-dated delivery via dto.deliveryDate', async () => {
    const { sut, prisma } = makeSut({
      customer: {
        id: 'c1',
        sellerId: 's1',
        defaultQuantity: 1,
        pricePerJar: '30.00',
      },
      existingDelivery: null,
    });

    await sut.record(
      's1',
      { customerId: 'c1', deliveryDate: '2026-05-01' } as any,
      { userId: 'u1' } as any,
    );

    expect(prisma.delivery.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deliveryDate: new Date('2026-05-01T00:00:00.000Z'),
        }),
      }),
    );
    expect(prisma.delivery.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          deliveryDate: new Date('2026-05-01T00:00:00.000Z'),
        }),
      }),
    );
  });

  describe('jar-sale on shortfall (Phase 1)', () => {
    it('S1: shortfall = 0 (empties == quantity) → no jar sale created', async () => {
      const { sut, prisma } = makeSut({
        customer: {
          id: 'c1',
          sellerId: 's1',
          defaultQuantity: 2,
          pricePerJar: '30.00',
        },
        existingDelivery: null,
      });

      await sut.record(
        's1',
        { customerId: 'c1', quantity: 2, emptyReturned: 2 } as any,
        { userId: 'u1' } as any,
      );

      expect((prisma as any).product.findFirst).not.toHaveBeenCalled();
      expect((prisma as any).sale.create).not.toHaveBeenCalled();
    });

    it('S1: emptyReturned omitted (defaults to quantity) → no jar sale', async () => {
      const { sut, prisma } = makeSut({
        customer: {
          id: 'c1',
          sellerId: 's1',
          defaultQuantity: 3,
          pricePerJar: '30.00',
        },
        existingDelivery: null,
      });

      await sut.record(
        's1',
        { customerId: 'c1', quantity: 3 } as any,
        { userId: 'u1' } as any,
      );

      expect((prisma as any).sale.create).not.toHaveBeenCalled();
    });

    it('S2: shortfall > 0 → one BILL Sale with shortfall qty, jar price, sourceDeliveryId', async () => {
      const { sut, prisma } = makeSut({
        customer: {
          id: 'c1',
          sellerId: 's1',
          defaultQuantity: 2,
          pricePerJar: '30.00',
        },
        existingDelivery: null,
      });

      await sut.record(
        's1',
        {
          customerId: 'c1',
          quantity: 2,
          emptyReturned: 0,
          deliveryDate: '2026-05-13',
        } as any,
        { userId: 'u1' } as any,
      );

      expect((prisma as any).product.findFirst).toHaveBeenCalledWith({
        where: { sellerId: 's1', isJarProduct: true },
        select: { id: true, price: true },
      });

      expect((prisma as any).sale.create).toHaveBeenCalledTimes(1);
      const args = (prisma as any).sale.create.mock.calls[0][0];
      expect(args.data).toMatchObject({
        sellerId: 's1',
        customerId: 'c1',
        productId: 'jar-1',
        date: new Date('2026-05-13T00:00:00.000Z'),
        quantity: 2,
        paymentType: 'BILL',
        sourceDeliveryId: 'd1',
      });
      expect(args.data.riderId).toBeUndefined();
      // Decimal compare via .toString() so the test does not depend on impl.
      expect(args.data.unitPrice.toString()).toBe('200');
      expect(args.data.totalAmount.toString()).toBe('400');
    });

    it('S2: partial-return shortfall (qty 5, returned 2) → quantity 3 BILL Sale', async () => {
      const { sut, prisma } = makeSut({
        customer: {
          id: 'c1',
          sellerId: 's1',
          defaultQuantity: 5,
          pricePerJar: '30.00',
        },
        existingDelivery: null,
      });

      await sut.record(
        's1',
        { customerId: 'c1', quantity: 5, emptyReturned: 2 } as any,
        { userId: 'u1' } as any,
      );

      const args = (prisma as any).sale.create.mock.calls[0][0];
      expect(args.data.quantity).toBe(3);
      expect(args.data.totalAmount.toString()).toBe('600');
    });

    it('fails loudly if the seller has no Empty Jar product', async () => {
      const { sut } = makeSut({
        customer: {
          id: 'c1',
          sellerId: 's1',
          defaultQuantity: 2,
          pricePerJar: '30.00',
        },
        existingDelivery: null,
        jarProduct: null,
      });

      await expect(
        sut.record(
          's1',
          { customerId: 'c1', quantity: 2, emptyReturned: 0 } as any,
          { userId: 'u1' } as any,
        ),
      ).rejects.toMatchObject({
        message: expect.stringContaining('Empty Jar product is missing'),
      });
    });
  });
});
