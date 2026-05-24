import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AuditAction, AuditActorRole, AuditEntityType } from '@prisma/client';
import { CustomerService } from './customer.service';
import type { AuditLogService } from '../../audit-log/services/audit-log.service';
import type { PrismaService } from '../../prisma/services/prisma.service';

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

    const sut = new CustomerService(prisma, noopAuditLog());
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
      sut: new CustomerService(prisma, auditLog),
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
      snapshot: { before: 2, delta: 5, after: 7, reason: 'pre-rollout backfill' },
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
