import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DeliveryService } from './delivery.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import type { PlatformFeeService } from '../../platform-fee/services/platform-fee.service';
import type { PlatformFeeLedgerService } from '../../platform-fee/services/platform-fee-ledger.service';
import type { AuditLogService } from '../../audit-log/services/audit-log.service';

// Spec covers DeliveryService.{record, update, remove}. The Phase 2 block at
// the bottom (see docs/jar-balance-implementation-phases.plan.md) exercises the
// Customer.jarBalance increments/decrements the service performs alongside
// every delivery write — they must stay inside the same transaction.

describe('DeliveryService', () => {
  const fixedNow = new Date('2026-05-13T10:00:00.000Z');

  // Mock factory. `existingDelivery` doubles as the row returned to update/remove
  // when a test exercises those paths. The transactional client `tx` exposes
  // only the surface the SUT actually touches; everything else throws if
  // accessed by mistake — making missing wiring loud rather than silent.
  const makeSut = (seed?: {
    customer?: unknown;
    existingDelivery?: unknown;
    createThrows?: unknown;
    updatedDelivery?: unknown;
  }) => {
    const customerUpdate = jest.fn().mockImplementation(async () => ({}));
    const deliveryUpdate = jest
      .fn()
      .mockImplementation(async () => seed?.updatedDelivery ?? {});
    const deliveryDelete = jest.fn().mockResolvedValue({});

    const prisma = {
      customer: {
        findFirst: jest.fn().mockResolvedValue(seed?.customer ?? null),
        findMany: jest.fn().mockResolvedValue([]),
        update: customerUpdate,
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
        update: deliveryUpdate,
        delete: deliveryDelete,
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          delivery: {
            create: prisma.delivery.create as unknown as (
              args: unknown,
            ) => Promise<unknown>,
            update: deliveryUpdate,
            delete: deliveryDelete,
          },
          customer: { update: customerUpdate },
        }),
      ),
    } as unknown as PrismaService;

    const platformFee = {
      getActive: jest
        .fn()
        .mockResolvedValue({ deliveryFeePct: new Prisma.Decimal('0.00') }),
      feeFor: jest.fn().mockReturnValue(new Prisma.Decimal('0.00')),
    } as unknown as PlatformFeeService;

    const ledger = {
      recordDeliveryCharge: jest.fn(),
      adjustDelivery: jest.fn(),
      reverseDelivery: jest.fn(),
    } as unknown as PlatformFeeLedgerService;

    const auditLog = {
      record: jest.fn(),
      recordMany: jest.fn(),
    } as unknown as AuditLogService;

    const sut = new DeliveryService(prisma, platformFee, ledger, auditLog);
    return { sut, prisma, customerUpdate };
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

  // ---------------------------------------------------------------------------
  // Phase 2 — Customer.jarBalance is mutated alongside every delivery write.
  // See docs/jar-balance-implementation-phases.plan.md §2.
  // ---------------------------------------------------------------------------

  describe('Customer.jarBalance writes', () => {
    const customerSeed = {
      id: 'c1',
      sellerId: 's1',
      defaultQuantity: 2,
      pricePerJar: '30.00',
    };

    it('record: increments jarBalance by (quantity - emptyReturned)', async () => {
      const { sut, customerUpdate } = makeSut({ customer: customerSeed });

      // 2 delivered, 0 returned → +2 net jars held by customer.
      await sut.record(
        's1',
        { customerId: 'c1', quantity: 2, emptyReturned: 0 } as any,
        { userId: 'u1' } as any,
      );

      expect(customerUpdate).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { jarBalance: { increment: 2 } },
      });
    });

    it('record: skips the customer.update when delta is 0 (balanced delivery)', async () => {
      const { sut, customerUpdate } = makeSut({ customer: customerSeed });

      // Balanced delivery: 2 delivered, 2 returned → 0 net jar change.
      await sut.record(
        's1',
        { customerId: 'c1', quantity: 2, emptyReturned: 2 } as any,
        { userId: 'u1' } as any,
      );

      expect(customerUpdate).not.toHaveBeenCalled();
    });

    it('record: skipped delivery does not touch jarBalance', async () => {
      const { sut, customerUpdate } = makeSut({ customer: customerSeed });

      await sut.record(
        's1',
        { customerId: 'c1', isSkipped: true } as any,
        { userId: 'u1' } as any,
      );

      expect(customerUpdate).not.toHaveBeenCalled();
    });

    it('update: applies the net delta between old and new rows (qty 2→3, returned 0→0 → +1)', async () => {
      const existing = {
        id: 'd1',
        sellerId: 's1',
        customerId: 'c1',
        quantity: 2,
        emptyReturned: 0,
        isSkipped: false,
        unitPrice: new Prisma.Decimal('30.00'),
        platformFeePct: new Prisma.Decimal('0.00'),
        platformFeeAmount: new Prisma.Decimal('0.00'),
        deliveryDate: new Date('2026-05-13T00:00:00.000Z'),
        riderId: null,
        batchJobId: null,
        createdAt: fixedNow,
      };
      const updated = { ...existing, quantity: 3 };
      const { sut, customerUpdate } = makeSut({
        existingDelivery: existing,
        updatedDelivery: updated,
      });

      await sut.update(
        's1',
        'd1',
        { quantity: 3 } as any,
        { userId: 'u1' } as any,
      );

      expect(customerUpdate).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { jarBalance: { increment: 1 } },
      });
    });

    it('update: returns 0→2 with quantity unchanged → −2 delta', async () => {
      const existing = {
        id: 'd1',
        sellerId: 's1',
        customerId: 'c1',
        quantity: 2,
        emptyReturned: 0,
        isSkipped: false,
        unitPrice: new Prisma.Decimal('30.00'),
        platformFeePct: new Prisma.Decimal('0.00'),
        platformFeeAmount: new Prisma.Decimal('0.00'),
        deliveryDate: new Date('2026-05-13T00:00:00.000Z'),
        riderId: null,
        batchJobId: null,
        createdAt: fixedNow,
      };
      const updated = { ...existing, emptyReturned: 2 };
      const { sut, customerUpdate } = makeSut({
        existingDelivery: existing,
        updatedDelivery: updated,
      });

      await sut.update(
        's1',
        'd1',
        { emptyReturned: 2 } as any,
        { userId: 'u1' } as any,
      );

      expect(customerUpdate).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { jarBalance: { increment: -2 } },
      });
    });

    it('update: toggling isSkipped=true reverts the prior contribution', async () => {
      // Existing row contributed +2 (q=2, e=0). Marking it skipped wipes that
      // contribution out: delta = 0 - 2 = -2.
      const existing = {
        id: 'd1',
        sellerId: 's1',
        customerId: 'c1',
        quantity: 2,
        emptyReturned: 0,
        isSkipped: false,
        unitPrice: new Prisma.Decimal('30.00'),
        platformFeePct: new Prisma.Decimal('0.00'),
        platformFeeAmount: new Prisma.Decimal('0.00'),
        deliveryDate: new Date('2026-05-13T00:00:00.000Z'),
        riderId: null,
        batchJobId: null,
        createdAt: fixedNow,
      };
      const updated = { ...existing, isSkipped: true, quantity: 0 };
      const { sut, customerUpdate } = makeSut({
        existingDelivery: existing,
        updatedDelivery: updated,
      });

      await sut.update(
        's1',
        'd1',
        { isSkipped: true } as any,
        { userId: 'u1' } as any,
      );

      expect(customerUpdate).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { jarBalance: { increment: -2 } },
      });
    });

    it('update: no-op edit leaves jarBalance untouched (delta = 0)', async () => {
      const existing = {
        id: 'd1',
        sellerId: 's1',
        customerId: 'c1',
        quantity: 2,
        emptyReturned: 0,
        isSkipped: false,
        unitPrice: new Prisma.Decimal('30.00'),
        platformFeePct: new Prisma.Decimal('0.00'),
        platformFeeAmount: new Prisma.Decimal('0.00'),
        deliveryDate: new Date('2026-05-13T00:00:00.000Z'),
        riderId: null,
        batchJobId: null,
        createdAt: fixedNow,
      };
      const { sut, customerUpdate } = makeSut({
        existingDelivery: existing,
        updatedDelivery: { ...existing },
      });

      // Only metadata change (riderId-style)—no jar maths, hence DTO empty.
      await sut.update('s1', 'd1', {} as any, { userId: 'u1' } as any);

      expect(customerUpdate).not.toHaveBeenCalled();
    });

    it('remove: reverses the deleted delivery’s contribution', async () => {
      const existing = {
        id: 'd1',
        sellerId: 's1',
        customerId: 'c1',
        quantity: 2,
        emptyReturned: 0,
        isSkipped: false,
        unitPrice: new Prisma.Decimal('30.00'),
        platformFeePct: new Prisma.Decimal('0.00'),
        platformFeeAmount: new Prisma.Decimal('0.00'),
        deliveryDate: new Date('2026-05-13T00:00:00.000Z'),
        riderId: null,
        batchJobId: null,
        createdAt: fixedNow,
      };
      const { sut, customerUpdate } = makeSut({ existingDelivery: existing });

      await sut.remove('s1', 'd1', { userId: 'u1' } as any);

      expect(customerUpdate).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { jarBalance: { increment: -2 } },
      });
    });

    it('remove: skipped delivery contributes nothing, so no customer.update', async () => {
      const existing = {
        id: 'd1',
        sellerId: 's1',
        customerId: 'c1',
        quantity: 0,
        emptyReturned: 0,
        isSkipped: true,
        unitPrice: new Prisma.Decimal('30.00'),
        platformFeePct: new Prisma.Decimal('0.00'),
        platformFeeAmount: new Prisma.Decimal('0.00'),
        deliveryDate: new Date('2026-05-13T00:00:00.000Z'),
        riderId: null,
        batchJobId: null,
        createdAt: fixedNow,
      };
      const { sut, customerUpdate } = makeSut({ existingDelivery: existing });

      await sut.remove('s1', 'd1', { userId: 'u1' } as any);

      expect(customerUpdate).not.toHaveBeenCalled();
    });

    it('round-trip: record then matching remove nets to zero (regression guard)', async () => {
      // First simulate the create: q=2, e=0 → +2.
      const recordSut = makeSut({ customer: customerSeed });
      await recordSut.sut.record(
        's1',
        { customerId: 'c1', quantity: 2, emptyReturned: 0 } as any,
        { userId: 'u1' } as any,
      );
      expect(recordSut.customerUpdate).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { jarBalance: { increment: 2 } },
      });

      // Then simulate removing the same row: must apply −2 to cancel out.
      const removeSut = makeSut({
        existingDelivery: {
          id: 'd1',
          sellerId: 's1',
          customerId: 'c1',
          quantity: 2,
          emptyReturned: 0,
          isSkipped: false,
          unitPrice: new Prisma.Decimal('30.00'),
          platformFeePct: new Prisma.Decimal('0.00'),
          platformFeeAmount: new Prisma.Decimal('0.00'),
          deliveryDate: new Date('2026-05-13T00:00:00.000Z'),
          riderId: null,
          batchJobId: null,
          createdAt: fixedNow,
        },
      });
      await removeSut.sut.remove('s1', 'd1', { userId: 'u1' } as any);
      expect(removeSut.customerUpdate).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { jarBalance: { increment: -2 } },
      });
    });
  });
});
