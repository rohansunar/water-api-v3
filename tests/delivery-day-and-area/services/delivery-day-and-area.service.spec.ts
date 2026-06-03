import { NotFoundException } from '@nestjs/common';
import { DeliveryDayAndAreaService } from 'src/delivery-day-and-area/services/delivery-day-and-area.service';
import { allocateCustomerCode } from 'src/customer/services/customer-code.util';
import type { PrismaService } from 'src/prisma/services/prisma.service';
import type { Prisma } from '@prisma/client';

// ────────────────────────────────────────────────────────────────────────────
// Phase 7 — tests for the seller-facing DeliveryDayAndAreaService.
//
// Scope: only the customerCode-sequence touch-points added in Phase 4.
// Existing CRUD endpoints (create/list/update/softDelete) are not retested
// here — they were untouched beyond the additive `codePrefix` field.
//
// Why this file exists at all: previously the service had no spec. Adding
// one now (a) pins down `setNextCustomerSeq`, and (b) gives us a
// regression net for the cross-service contract with
// `allocateCustomerCode` — the bug we'd most likely ship is "seller resets
// to 43 and the next code comes out as 1 anyway".
// ────────────────────────────────────────────────────────────────────────────

describe('DeliveryDayAndAreaService.setNextCustomerSeq', () => {
  const makeSut = (opts?: {
    /** result of assertOwned's findFirst — explicit null = "not owned" */
    owned?: { id: string } | null;
    /** result of the seq-update */
    updated?: { id: string; nextCustomerSeq: number };
  }) => {
    // Distinguish "key absent" from "explicit null". `?? { id: 'a1' }`
    // would coalesce nulls into the default and silently pass the
    // "not-owned" test, so we honour explicit nulls instead.
    const owned = opts && 'owned' in opts ? opts.owned : { id: 'a1' };

    const prisma = {
      deliveryDayAndArea: {
        findFirst: jest.fn().mockResolvedValue(owned),
        update: jest
          .fn()
          .mockResolvedValue(
            opts?.updated ?? { id: 'a1', nextCustomerSeq: 43 },
          ),
      },
    } as unknown as PrismaService;
    return { sut: new DeliveryDayAndAreaService(prisma), prisma };
  };

  it('updates nextCustomerSeq and returns the new value', async () => {
    const { sut, prisma } = makeSut({
      updated: { id: 'a1', nextCustomerSeq: 43 },
    });

    const res = await sut.setNextCustomerSeq('s1', 'a1', { next: 43 });

    expect(res).toEqual({ id: 'a1', nextCustomerSeq: 43 });
    expect(prisma.deliveryDayAndArea.update).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { nextCustomerSeq: 43 },
      select: { id: true, nextCustomerSeq: true },
    });
  });

  it('throws NotFoundException when the area does not belong to this seller', async () => {
    // assertOwned uses findFirst with both id + sellerId — null means
    // either id missing or seller mismatch. Either way: 404.
    const { sut, prisma } = makeSut({ owned: null });

    await expect(
      sut.setNextCustomerSeq('wrong-seller', 'a1', { next: 5 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.deliveryDayAndArea.update).not.toHaveBeenCalled();
  });
});

describe('allocateCustomerCode consumes the post-setNextCustomerSeq counter', () => {
  // Integration-style: assert that the helper used by CustomerService.create
  // produces the code a seller would expect immediately after resetting
  // the area's nextCustomerSeq. We don't go through the service here —
  // we model the new persisted state directly and call the helper.
  it('returns the formatted code at the seller-supplied seq position', async () => {
    // Simulate "seller just POSTed { next: 43 }" — area now reads:
    //   codePrefix = "P", nextCustomerSeq = 43.
    // First allocation: update returns 44, code uses 43 → "P0043".
    const tx = {
      deliveryDayAndArea: {
        findUnique: jest.fn().mockResolvedValue({ codePrefix: 'P' }),
        update: jest.fn().mockResolvedValue({ nextCustomerSeq: 44 }),
      },
    } as unknown as Prisma.TransactionClient;

    expect(await allocateCustomerCode(tx, 'a1')).toBe('P0043');
  });
});

describe('DeliveryDayAndAreaService.create restores soft-deleted area', () => {
  const makeSut = (opts?: {
    existing?: { id: string } | null;
    created?: { id: string; name: string; codePrefix?: string | null };
  }) => {
    const existing = opts?.existing ?? null;
    const created = opts?.created ?? {
      id: 'new1',
      name: 'Area 1',
      codePrefix: null,
    };

    const prisma = {
      deliveryDayAndArea: {
        findFirst: jest.fn().mockResolvedValue(existing),
        create: jest.fn().mockResolvedValue(created),
        update: jest.fn(),
      },
    } as unknown as PrismaService;

    return { sut: new DeliveryDayAndAreaService(prisma), prisma };
  };

  it('restores inactive record when area with same name was soft-deleted', async () => {
    const { sut, prisma } = makeSut({
      existing: { id: 'soft1' },
    });

    await sut.create('s1', { name: 'Area 1', codePrefix: 'P' });

    expect(prisma.deliveryDayAndArea.findFirst).toHaveBeenCalledWith({
      where: { sellerId: 's1', name: 'Area 1', isActive: false },
    });
    expect(prisma.deliveryDayAndArea.update).toHaveBeenCalledWith({
      where: { id: 'soft1' },
      data: { isActive: true, codePrefix: 'P' },
    });
    expect(prisma.deliveryDayAndArea.create).not.toHaveBeenCalled();
  });

  it('creates new record when no soft-deleted area exists', async () => {
    const { sut, prisma } = makeSut({ existing: null });

    await sut.create('s1', { name: 'Area 1', codePrefix: 'P' });

    expect(prisma.deliveryDayAndArea.findFirst).toHaveBeenCalledWith({
      where: { sellerId: 's1', name: 'Area 1', isActive: false },
    });
    expect(prisma.deliveryDayAndArea.create).toHaveBeenCalledWith({
      data: { sellerId: 's1', name: 'Area 1', codePrefix: 'P' },
    });
    expect(prisma.deliveryDayAndArea.update).not.toHaveBeenCalled();
  });
});
