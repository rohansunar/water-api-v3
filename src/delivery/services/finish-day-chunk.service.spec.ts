import { Prisma } from '@prisma/client';
import { Logger } from '@nestjs/common';
import { FinishDayChunkService } from './finish-day-chunk.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import type { PlatformFeeService } from '../../platform-fee/services/platform-fee.service';

// Spec covers the Phase 3 contract for the chunk worker — see
// docs/jar-balance-implementation-phases.plan.md §3:
//  - jarBalance increments per customer reflect netJarChange(row).
//  - A full retry (createMany count = 0) DOES NOT re-apply the deltas.
//  - A partial dedup (0 < count < rows.length) still applies but logs a WARN.

describe('FinishDayChunkService.processChunk', () => {
  const fixedDate = new Date('2026-05-13T00:00:00.000Z');

  // Three customers covering the three jar-balance flavours the helper handles:
  //   c-plus:  q=2, e=0       → delta +2 (held jars)
  //   c-minus: q=1, e=3       → delta −2 (returned more than delivered)
  //   c-skip:  isSkipped=true → delta  0 (no DB write)
  const customers = [
    {
      id: 'c-plus',
      sellerId: 's1',
      defaultQuantity: 2,
      pricePerJar: new Prisma.Decimal('30.00'),
      jarBalance: 0,
    },
    {
      id: 'c-minus',
      sellerId: 's1',
      defaultQuantity: 1,
      pricePerJar: new Prisma.Decimal('30.00'),
      jarBalance: 0,
    },
    {
      id: 'c-skip',
      sellerId: 's1',
      defaultQuantity: 2,
      pricePerJar: new Prisma.Decimal('30.00'),
      jarBalance: 0,
    },
  ];

  // Per-customer overrides drive the test scenarios. `BatchJob.overrides` is a
  // jsonb column → Prisma deserializes it to a JS array, so the spec passes an
  // array directly (parseOverrides requires Array.isArray).
  const overrides = [
    { customerId: 'c-plus', quantity: 2, emptyReturned: 0 },
    { customerId: 'c-minus', quantity: 1, emptyReturned: 3 },
    { customerId: 'c-skip', isSkipped: true },
  ];

  const baseJob = {
    id: 'job-1',
    sellerId: 's1',
    deliveryDate: fixedDate,
    type: 'FINISH_DAY' as const,
    status: 'RUNNING' as const,
    deliveryFeePct: new Prisma.Decimal('0.00'),
    deliveryDayAndAreaId: 'area-1',
    riderId: null,
    actorRole: 'SELLER' as const,
    actorId: 'u1',
    totalCustomers: 3,
    processedCustomers: 0,
    failedCustomers: 0,
    idempotencyKey: null,
    lastError: null,
    overrides,
    startedAt: fixedDate,
    completedAt: null,
    createdAt: fixedDate,
  };

  const makeSut = (opts?: {
    pending?: typeof customers;
    createManyCount?: number;
  }) => {
    const pending = opts?.pending ?? customers;
    const createManyCount =
      opts?.createManyCount ?? pending.length; // default = clean run

    const customerUpdate = jest.fn().mockResolvedValue({});
    const ledgerCreateMany = jest.fn().mockResolvedValue({ count: 0 });
    const walletUpsert = jest.fn().mockResolvedValue({});
    const auditCreateMany = jest.fn().mockResolvedValue({ count: 0 });
    const deliveryCreateMany = jest
      .fn()
      .mockResolvedValue({ count: createManyCount });

    const prisma = {
      customer: {
        findMany: jest.fn().mockResolvedValue(pending),
        update: customerUpdate,
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          delivery: { createMany: deliveryCreateMany },
          platformFeeLedgerEntry: { createMany: ledgerCreateMany },
          sellerWallet: { upsert: walletUpsert },
          customer: { update: customerUpdate },
          auditLog: { createMany: auditCreateMany },
        }),
      ),
    } as unknown as PrismaService;

    const platformFee = {
      // 0% fee keeps the wallet path quiet — the tests focus on jarBalance.
      feeFor: jest.fn().mockReturnValue(new Prisma.Decimal('0.00')),
    } as unknown as PlatformFeeService;

    const sut = new FinishDayChunkService(prisma, platformFee);
    return {
      sut,
      prisma,
      customerUpdate,
      deliveryCreateMany,
    };
  };

  it('applies the per-customer net jar delta after a successful chunk insert', async () => {
    const { sut, customerUpdate } = makeSut();

    const result = await sut.processChunk(baseJob as any, 100);

    expect(result).toEqual({ processed: 3, done: false });
    // c-plus: +2, c-minus: -2; c-skip contributes 0 → no update.
    expect(customerUpdate).toHaveBeenCalledTimes(2);
    expect(customerUpdate).toHaveBeenCalledWith({
      where: { id: 'c-plus' },
      data: { jarBalance: { increment: 2 } },
    });
    expect(customerUpdate).toHaveBeenCalledWith({
      where: { id: 'c-minus' },
      data: { jarBalance: { increment: -2 } },
    });
  });

  it('returns done=true and skips writes when no customers are pending', async () => {
    const { sut, customerUpdate, deliveryCreateMany } = makeSut({ pending: [] });

    const result = await sut.processChunk(baseJob as any, 100);

    expect(result).toEqual({ processed: 0, done: true });
    expect(deliveryCreateMany).not.toHaveBeenCalled();
    expect(customerUpdate).not.toHaveBeenCalled();
  });

  it('does not re-apply jarBalance on a full retry (createMany count = 0)', async () => {
    // Simulates the worker re-running an already-completed chunk: every row
    // hits the (customerId, deliveryDate) unique constraint, skipDuplicates
    // swallows them all → count: 0 → jarBalance must NOT move.
    const { sut, customerUpdate } = makeSut({ createManyCount: 0 });

    await sut.processChunk(baseJob as any, 100);

    expect(customerUpdate).not.toHaveBeenCalled();
  });

  it('logs a WARN and still applies deltas on a partial dedup (count < rows.length)', async () => {
    // 3 rows in the chunk but only 2 new ones landed. Per the plan this is an
    // unexpected edge case (the `pending` filter should prevent it), so the
    // service warns loudly while still applying.
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { sut, customerUpdate } = makeSut({ createManyCount: 2 });

    await sut.processChunk(baseJob as any, 100);

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('partial dedup detected'),
    );
    expect(customerUpdate).toHaveBeenCalledTimes(2);

    warnSpy.mockRestore();
  });
});
