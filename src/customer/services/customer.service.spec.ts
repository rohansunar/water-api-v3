import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  AuditActorRole,
  AuditEntityType,
  Prisma,
} from '@prisma/client';
import { CustomerService } from './customer.service';
import type { AuditLogService } from '../../audit-log/services/audit-log.service';
import type { PlanAccessService } from '../../subscription/services/plan-access.service';
import type { PrismaService } from '../../prisma/services/prisma.service';

const noopPlanAccess = (): PlanAccessService =>
  ({
    assertWithinCustomerLimit: jest.fn().mockResolvedValue(undefined),
    assertFeatureEnabled: jest.fn().mockResolvedValue(undefined),
    getPlanSnapshot: jest.fn().mockResolvedValue(null),
  }) as unknown as PlanAccessService;

// Minimal AuditLogService stand-in for tests that don't exercise audit
// behaviour — keeps the constructor satisfied after Phase 6.
const noopAuditLog = (): AuditLogService =>
  ({
    record: jest.fn().mockResolvedValue(undefined),
    recordMany: jest.fn().mockResolvedValue(undefined),
  }) as unknown as AuditLogService;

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

    const sut = new CustomerService(prisma, noopAuditLog(), noopPlanAccess());
    return { sut, prisma };
  };

  it('passes query.skip through to Prisma skip/take (offset pagination)', async () => {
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
      expect.objectContaining({ skip: 150, take: 20 }),
    );
  });

  it('returns hasMore=true when there are still rows beyond the current offset', async () => {
    const { sut } = makeSut({ total: 3000, data: [] });

    const res = await sut.list('s1', { limit: 20, skip: 151 });

    expect(res.data).toEqual([]);
    expect(res.hasMore).toBe(true);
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

describe('CustomerService.updateGeopointForRider', () => {
  const makeSut = (seed?: { updated?: number }) => {
    const prisma = {
      $executeRaw: jest.fn().mockResolvedValue(seed?.updated ?? 1),
    } as unknown as PrismaService;

    const sut = new CustomerService(prisma, noopAuditLog(), noopPlanAccess());
    return { sut, prisma };
  };

  it('updates geopoint for a customer owned by the rider', async () => {
    const { sut, prisma } = makeSut({ updated: 1 });

    const res = await sut.updateGeopointForRider('r1', 'c1', {
      lat: 12.34,
      lng: 56.78,
    });

    expect(prisma.$executeRaw).toHaveBeenCalled();
    expect(res).toEqual({ id: 'c1', lat: 12.34, lng: 56.78 });
  });

  it('throws 404 when the rider does not own the customer', async () => {
    const { sut } = makeSut({ updated: 0 });

    await expect(
      sut.updateGeopointForRider('r1', 'c1', { lat: 12.34, lng: 56.78 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

/**
 * Phase 6 — manual jar-balance adjustment.
 *
 * Covers the behaviour contract from the plan:
 *  - positive / negative / makes-zero / goes-negative deltas
 *  - non-owning seller gets 404 (silent rejection)
 *  - empty / whitespace-only reason rejected
 *  - update + audit log row commit in the SAME transaction
 *  - snapshot carries `{ before, delta, after, reason }`
 *
 * See docs/jar-balance-implementation-phases.plan.md §Phase 6.
 */
describe('CustomerService.adjustJarBalance', () => {
  type CustomerSeed = { id: string; jarBalance: number } | null;

  // Build a SUT primed with a specific customer (or null to simulate the
  // "wrong seller" / "not found" path).
  const makeAdjSut = (initial: CustomerSeed) => {
    const tx = {
      customer: { update: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      customer: {
        findFirst: jest.fn().mockResolvedValue(initial),
      },
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;

    const auditLog = {
      record: jest.fn().mockResolvedValue(undefined),
      recordMany: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    return {
      sut: new CustomerService(prisma, auditLog, noopPlanAccess()),
      prisma,
      tx,
      auditLog,
    };
  };

  const actor = { role: AuditActorRole.SELLER, id: 's1' };

  it('increments jarBalance by a positive delta and records an audit row', async () => {
    const { sut, tx, auditLog } = makeAdjSut({ id: 'c1', jarBalance: 2 });

    const result = await sut.adjustJarBalance(
      's1',
      'c1',
      { delta: 5, reason: 'pre-rollout backfill' },
      actor,
    );

    expect(result).toEqual({
      before: 2,
      delta: 5,
      after: 7,
      reason: 'pre-rollout backfill',
    });
    expect(tx.customer.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { jarBalance: { increment: 5 } },
    });
    expect(auditLog.record).toHaveBeenCalledTimes(1);
    const [event, txArg] = (auditLog.record as jest.Mock).mock.calls[0];
    expect(event).toMatchObject({
      sellerId: 's1',
      entityType: AuditEntityType.CUSTOMER,
      entityId: 'c1',
      action: AuditAction.UPDATED,
      actor,
      snapshot: {
        before: 2,
        delta: 5,
        after: 7,
        reason: 'pre-rollout backfill',
      },
    });
    // Audit row must commit inside the same transaction as the update.
    expect(txArg).toBe(tx);
  });

  it('applies a negative delta correctly', async () => {
    const { sut, tx } = makeAdjSut({ id: 'c1', jarBalance: 10 });

    const result = await sut.adjustJarBalance(
      's1',
      'c1',
      { delta: -3, reason: 'returned outside the app' },
      actor,
    );

    expect(result.before).toBe(10);
    expect(result.after).toBe(7);
    expect(tx.customer.update.mock.calls[0][0].data.jarBalance).toEqual({
      increment: -3,
    });
  });

  it('allows the resulting balance to land exactly on zero', async () => {
    const { sut } = makeAdjSut({ id: 'c1', jarBalance: 4 });

    const result = await sut.adjustJarBalance(
      's1',
      'c1',
      { delta: -4, reason: 'reset' },
      actor,
    );

    expect(result.after).toBe(0);
  });

  it('allows the resulting balance to go negative (customer credit)', async () => {
    // Plan §6.4: "Negative result allowed (matches plan: we owe customer credit)".
    const { sut } = makeAdjSut({ id: 'c1', jarBalance: 1 });

    const result = await sut.adjustJarBalance(
      's1',
      'c1',
      { delta: -3, reason: 'we owe customer 2 jars' },
      actor,
    );

    expect(result.after).toBe(-2);
  });

  it('rejects a whitespace-only reason (defence-in-depth past DTO validation)', async () => {
    const { sut, prisma } = makeAdjSut({ id: 'c1', jarBalance: 5 });

    await expect(
      sut.adjustJarBalance('s1', 'c1', { delta: 1, reason: '   ' }, actor),
    ).rejects.toBeInstanceOf(BadRequestException);
    // No DB activity if the reason check fails up-front.
    expect(prisma.customer.findFirst).not.toHaveBeenCalled();
  });

  it('returns 404 for a customer that does not belong to this seller (silent rejection)', async () => {
    const { sut, prisma } = makeAdjSut(null);

    await expect(
      sut.adjustJarBalance('s1', 'c1', { delta: 1, reason: 'oops' }, actor),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('trims surrounding whitespace from `reason` before persisting', async () => {
    const { sut, auditLog } = makeAdjSut({ id: 'c1', jarBalance: 0 });

    await sut.adjustJarBalance(
      's1',
      'c1',
      { delta: 2, reason: '  manual sync  ' },
      actor,
    );

    const event = (auditLog.record as jest.Mock).mock.calls[0][0];
    expect(event.snapshot.reason).toBe('manual sync');
  });
});

// ────────────────────────────────────────────────────────────────────────────
// Phase 7 — tests for the customerCode (area-wise ID) feature.
//
// Behaviours under test (see docs/customer-id-area-wise.api-v1.plan.md):
//   • create: manual code wins; else auto-gen when area has prefix; else null;
//             P2002 on (sellerId, customerCode) → 409 ConflictException.
//   • update: manual edit allowed; P2002 → 409; area change preserves code.
//   • list:   `search` matches customerCode; response carries customerCode.
//   • bulkUploadCsv: per-row tx with the same auto-gen rules; row-level
//                    failure messages on conflict.
// ────────────────────────────────────────────────────────────────────────────

const noopAudit = (): AuditLogService =>
  ({
    record: jest.fn().mockResolvedValue(undefined),
    recordMany: jest.fn().mockResolvedValue(undefined),
  }) as unknown as AuditLogService;

// Builds a Prisma mock that supports BOTH transaction shapes:
//   • array form (used by list)            → resolves Promise.all
//   • interactive callback (used by create/update/bulk) → invokes with `tx`
type CodeTx = {
  customer: { create: jest.Mock };
  deliveryDayAndArea: { findUnique: jest.Mock; update: jest.Mock };
};

// Builds a Prisma mock for bulk CSV upload tests with area name resolution
type BulkTx = {
  customer: { create: jest.Mock };
  deliveryDayAndArea: { findFirst: jest.Mock; update: jest.Mock };
};

const makeBulkSut = (opts?: {
  area?: { id: string; codePrefix: string | null } | null;
  nextSeq?: number;
  createError?: unknown;
  createResult?: unknown;
}) => {
  const bulkTx: BulkTx = {
    customer: {
      create: opts?.createError
        ? jest.fn().mockRejectedValue(opts.createError)
        : jest.fn().mockResolvedValue(opts?.createResult ?? { id: 'c1' }),
    },
    deliveryDayAndArea: {
      findFirst: jest.fn().mockResolvedValue(opts?.area ?? null),
      update: jest
        .fn()
        .mockResolvedValue({ nextCustomerSeq: opts?.nextSeq ?? 0 }),
    },
  };
  const prisma = {
    deliveryDayAndArea: {
      findFirst: jest.fn().mockResolvedValue(opts?.area ?? null),
    },
    $transaction: jest.fn(async (input: unknown) => {
      if (typeof input === 'function') {
        return (input as (t: BulkTx) => unknown)(bulkTx);
      }
      return Promise.all(input as Promise<unknown>[]);
    }),
  } as unknown as PrismaService;

  return {
    sut: new CustomerService(prisma, noopAudit(), noopPlanAccess()),
    prisma,
    bulkTx,
  };
};

const makeAreaResolvingPrisma = (opts?: {
  area?: { id: string; codePrefix: string | null } | null;
  nextSeq?: number;
  createError?: unknown;
  createResult?: unknown;
}) => {
  const tx: BulkTx & {
    deliveryDayAndArea: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
    };
  } = {
    customer: {
      create: opts?.createError
        ? jest.fn().mockRejectedValue(opts.createError)
        : jest.fn().mockResolvedValue(opts?.createResult ?? { id: 'c1' }),
    },
    deliveryDayAndArea: {
      findFirst: jest.fn().mockResolvedValue(opts?.area ?? null),
      findUnique: jest.fn().mockResolvedValue(opts?.area ?? null),
      update: jest
        .fn()
        .mockResolvedValue({ nextCustomerSeq: opts?.nextSeq ?? 0 }),
    },
  };
  const prisma = {
    deliveryDayAndArea: {
      findFirst: jest.fn().mockResolvedValue(opts?.area ?? null),
    },
    $transaction: jest.fn(async (input: unknown) => {
      if (typeof input === 'function') {
        return (input as (t: typeof tx) => unknown)(tx);
      }
      return Promise.all(input as Promise<unknown>[]);
    }),
  } as unknown as PrismaService;
  return { prisma, tx };
};

const csv = (rows: string[]) => Buffer.from(rows.join('\n'));

const makeCodeSut = (opts?: {
  /** stub for the per-area prefix lookup inside allocateCustomerCode */
  area?: { codePrefix: string | null } | null;
  /** stub for the post-increment nextCustomerSeq returned by update */
  nextSeq?: number;
  /** if set, customer.create throws this error (e.g. simulated P2002) */
  createError?: unknown;
  /** value tx.customer.create resolves to on success */
  createResult?: unknown;
  /** root prisma.customer.update behaviour */
  customerUpdate?: jest.Mock;
  /** root prisma.customer.findFirst behaviour (assertOwned) */
  customerFindFirst?: jest.Mock;
}) => {
  const tx: CodeTx = {
    customer: {
      create: opts?.createError
        ? jest.fn().mockRejectedValue(opts.createError)
        : jest.fn().mockResolvedValue(opts?.createResult ?? { id: 'c1' }),
    },
    deliveryDayAndArea: {
      findUnique: jest.fn().mockResolvedValue(opts?.area ?? null),
      update: jest
        .fn()
        .mockResolvedValue({ nextCustomerSeq: opts?.nextSeq ?? 0 }),
    },
  };

  const prisma = {
    customer: {
      findFirst:
        opts?.customerFindFirst ?? jest.fn().mockResolvedValue({ id: 'c1' }),
      update: opts?.customerUpdate ?? jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn(async (input: unknown) => {
      if (typeof input === 'function') {
        return (input as (t: CodeTx) => unknown)(tx);
      }
      return Promise.all(input as Promise<unknown>[]);
    }),
  } as unknown as PrismaService;

  return {
    sut: new CustomerService(prisma, noopAudit(), noopPlanAccess()),
    prisma,
    tx,
  };
};

// Factory for a realistic P2002 instance so the translator's
// `instanceof` check passes. The minimum meta required is `target`.
const makeP2002 = (target: string[]) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target },
  });

describe('CustomerService.create — customerCode', () => {
  const baseDto = {
    name: 'Ramesh',
    phone: '+911234567890',
    deliveryDayAndAreaId: 'a1',
  };

  it('saves a manually-supplied customerCode verbatim (after trim)', async () => {
    const { sut, tx } = makeCodeSut({ area: { codePrefix: 'P' }, nextSeq: 2 });

    await sut.create('s1', { ...baseDto, customerCode: '  P0042  ' });

    expect(tx.customer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ customerCode: 'P0042', sellerId: 's1' }),
    });
    // Manual code path MUST short-circuit the allocator — no sequence burn.
    expect(tx.deliveryDayAndArea.update).not.toHaveBeenCalled();
  });

  it('auto-generates customerCode when code missing and area has a prefix', async () => {
    const { sut, tx } = makeCodeSut({ area: { codePrefix: 'P' }, nextSeq: 2 });

    await sut.create('s1', baseDto);

    expect(tx.customer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ customerCode: 'P0001' }),
    });
  });

  it('leaves customerCode null when the area has no prefix', async () => {
    const { sut, tx } = makeCodeSut({ area: { codePrefix: null } });

    await sut.create('s1', baseDto);

    expect(tx.customer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ customerCode: null }),
    });
  });

  it('leaves customerCode null when no area at all is provided', async () => {
    const { sut, tx } = makeCodeSut();

    await sut.create('s1', { name: 'Ramesh', phone: '+911234567890' });

    expect(tx.customer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ customerCode: null }),
    });
    // No area lookup needed when there's no areaId.
    expect(tx.deliveryDayAndArea.update).not.toHaveBeenCalled();
  });

  it('treats whitespace-only customerCode as "not provided" and falls back to auto-gen', async () => {
    const { sut, tx } = makeCodeSut({ area: { codePrefix: 'P' }, nextSeq: 2 });

    await sut.create('s1', { ...baseDto, customerCode: '   ' });

    expect(tx.customer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ customerCode: 'P0001' }),
    });
  });

  it('translates a P2002 on customerCode into a 409 ConflictException', async () => {
    const { sut } = makeCodeSut({
      area: { codePrefix: 'P' },
      nextSeq: 2,
      createError: makeP2002(['sellerId', 'customerCode']),
    });

    await expect(sut.create('s1', baseDto)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('passes through non-customerCode P2002 errors (e.g. some other constraint)', async () => {
    // Defence: only conflicts on the customerCode target translate. Any
    // other future unique constraint must surface its original error so
    // tests upstream can detect it.
    const err = makeP2002(['someOtherField']);
    const { sut } = makeCodeSut({
      area: { codePrefix: 'P' },
      nextSeq: 2,
      createError: err,
    });

    await expect(sut.create('s1', baseDto)).rejects.toBe(err);
  });
});

describe('CustomerService.update — customerCode', () => {
  it('translates a P2002 on customerCode into a 409 ConflictException', async () => {
    const customerUpdate = jest
      .fn()
      .mockRejectedValue(makeP2002(['sellerId', 'customerCode']));
    const { sut } = makeCodeSut({ customerUpdate });

    await expect(
      sut.update('s1', 'c1', { customerCode: 'P0042' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not touch customerCode when the dto omits it (area-change keeps code)', async () => {
    const customerUpdate = jest.fn().mockResolvedValue({});
    const { sut } = makeCodeSut({ customerUpdate });

    await sut.update('s1', 'c1', { deliveryDayAndAreaId: 'a2' });

    // The plan's locked decision 6: changing area must NOT rewrite the
    // existing code. The service simply passes `dto` through to Prisma,
    // and `dto` here has no customerCode key — so the column is untouched.
    expect(customerUpdate).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { deliveryDayAndAreaId: 'a2' },
    });
  });
});

describe('CustomerService.list — customerCode', () => {
  // Builds a list-only sut (the original `makeSut` helper is local to the
  // describe above, so we re-build inline to keep concerns separated).
  const makeListSut = (data: unknown[] = []) => {
    const prisma = {
      customer: {
        findMany: jest.fn().mockResolvedValue(data),
        count: jest.fn().mockResolvedValue(data.length),
      },
      $transaction: jest.fn(async (promises: Promise<unknown>[]) =>
        Promise.all(promises),
      ),
    } as unknown as PrismaService;
    return {
      sut: new CustomerService(prisma, noopAudit(), noopPlanAccess()),
      prisma,
    };
  };

  it('selects customerCode and adds it to the search OR clause', async () => {
    const { sut, prisma } = makeListSut([]);

    await sut.list('s1', { search: 'P0001' });

    const call = (prisma.customer.findMany as jest.Mock).mock.calls[0][0];
    expect(call.select.customerCode).toBe(true);
    expect(call.where.OR).toEqual(
      expect.arrayContaining([
        { customerCode: { contains: 'P0001', mode: 'insensitive' } },
      ]),
    );
  });

  it('echoes customerCode in the mapped response row', async () => {
    const row = {
      id: 'c1',
      sellerId: 's1',
      customerCode: 'P0001',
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
    const { sut } = makeListSut([row]);

    const res = await sut.list('s1', {});

    expect(res.data[0]).toEqual(
      expect.objectContaining({ customerCode: 'P0001' }),
    );
  });
});

describe('CustomerService.bulkUploadCsv — customerCode', () => {
  it('persists a row-supplied customerCode verbatim', async () => {
    const { sut, bulkTx } = makeBulkSut({
      area: { id: 'area-uuid', codePrefix: 'P' },
      nextSeq: 2,
    });

    const result = await sut.bulkUploadCsv(
      's1',
      csv([
        'name,phone,area,customerCode',
        'Ramesh,+911234567890,Mon Area,P0042',
      ]),
    );

    expect(result.created).toBe(1);
    expect(result.failed).toBe(0);
    expect(bulkTx.customer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ customerCode: 'P0042' }),
    });
  });

  it('auto-generates customerCode for rows missing it when the area has a prefix', async () => {
    const { prisma, tx } = makeAreaResolvingPrisma({
      area: { id: 'area-uuid', codePrefix: 'P' },
      nextSeq: 2,
    });
    const sut = new CustomerService(prisma, noopAudit(), noopPlanAccess());

    await sut.bulkUploadCsv(
      's1',
      csv(['name,phone,area', 'Ramesh,+911234567890,Mon Area']),
    );

    expect(tx.customer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        customerCode: 'P0001',
        deliveryDayAndAreaId: 'area-uuid',
      }),
    });
  });

  it('reports a row-level error when create throws P2002 (and continues the batch)', async () => {
    const { prisma, tx } = makeAreaResolvingPrisma({
      area: { id: 'area-uuid', codePrefix: 'P' },
      nextSeq: 2,
      createError: makeP2002(['sellerId', 'customerCode']),
    });
    // Override the create mock to simulate one failure then success
    (prisma.$transaction as jest.Mock).mockImplementation(
      async (input: unknown) => {
        if (typeof input === 'function') {
          const createMock = tx.customer.create;
          createMock
            .mockRejectedValueOnce(makeP2002(['sellerId', 'customerCode']))
            .mockResolvedValueOnce({ id: 'c2' });
          return input(tx);
        }
        return Promise.all(input as Promise<unknown>[]);
      },
    );
    const sut = new CustomerService(prisma, noopAudit(), noopPlanAccess());

    const result = await sut.bulkUploadCsv(
      's1',
      csv([
        'name,phone,area,customerCode',
        'Ramesh,+911234567890,Mon Area,P0001',
        'Suresh,+911234567891,Mon Area,P0002',
      ]),
    );

    expect(result.created).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.errors[0]).toEqual({
      row: 2,
      reason: 'customerCode already exists for this seller',
    });
  });

  it('rejects rows whose customerCode does not match the regex', async () => {
    const { sut } = makeBulkSut({
      area: { id: 'area-uuid', codePrefix: 'P' },
      nextSeq: 2,
    });

    const result = await sut.bulkUploadCsv(
      's1',
      csv([
        'name,phone,area,customerCode',
        'Ramesh,+911234567890,Mon Area,bad code!',
      ]),
    );

    expect(result.created).toBe(0);
    expect(result.failed).toBe(1);
    expect(result.errors[0].reason).toMatch(/customerCode/i);
  });
});
