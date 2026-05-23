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
  }) => {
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
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          delivery: {
            create: prisma.delivery.create as unknown as (
              args: unknown,
            ) => Promise<unknown>,
          },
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

});
