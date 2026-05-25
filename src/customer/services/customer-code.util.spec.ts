import type { Prisma } from '@prisma/client';
import {
  CUSTOMER_CODE_PAD,
  CUSTOMER_CODE_REGEX,
  allocateCustomerCode,
  formatCustomerCode,
} from './customer-code.util';

// ────────────────────────────────────────────────────────────────────────────
// Phase 7 — unit tests for the shared customerCode allocator (Phase 2).
//
// What these tests pin down:
//   1. `formatCustomerCode` zero-pads to `CUSTOMER_CODE_PAD` (4) digits.
//   2. `allocateCustomerCode` skips when the area has no `codePrefix`
//      (locked decision 5: no auto-gen without a prefix).
//   3. `allocateCustomerCode` increments the area's `nextCustomerSeq`
//      atomically and returns the formatted code derived from the
//      sequence value BEFORE the increment (`updated - 1`).
//
// Why this matters: the helper is consumed by both `CustomerService.create`
// (single create) and `CustomerService.bulkUploadCsv` (CSV import). Any
// drift here breaks two call sites at once.
// ────────────────────────────────────────────────────────────────────────────

describe('formatCustomerCode', () => {
  it('zero-pads the sequence to CUSTOMER_CODE_PAD digits', () => {
    expect(formatCustomerCode('P', 1)).toBe('P0001');
    expect(formatCustomerCode('P', 42)).toBe('P0042');
    expect(formatCustomerCode('AB', 9999)).toBe('AB9999');
  });

  it('does NOT truncate sequences beyond the pad width', () => {
    // KISS: pad is a minimum width, not a maximum — overflow stays visible
    // rather than wrapping silently, so a customer is never mis-coded.
    expect(formatCustomerCode('P', 10000)).toBe('P10000');
  });

  it('exposes the pad constant for downstream callers', () => {
    expect(CUSTOMER_CODE_PAD).toBe(4);
  });
});

describe('CUSTOMER_CODE_REGEX', () => {
  it.each([
    ['P0001', true],
    ['PR0042', true],
    ['A-1', true],
    ['', false], // empty rejected
    ['has space', false],
    ['has/slash', false],
    ['x'.repeat(33), false], // > 32 chars rejected
  ])('matches %s → %s', (input, expected) => {
    expect(CUSTOMER_CODE_REGEX.test(input)).toBe(expected);
  });
});

describe('allocateCustomerCode', () => {
  // Builds the minimal Prisma.TransactionClient shape the helper touches.
  const makeTx = (
    area: { codePrefix: string | null } | null,
    nextSeq?: number,
  ) =>
    ({
      deliveryDayAndArea: {
        findUnique: jest.fn().mockResolvedValue(area),
        update: jest
          .fn()
          .mockResolvedValue({ nextCustomerSeq: nextSeq ?? 0 }),
      },
    }) as unknown as Prisma.TransactionClient;

  it('returns null when the area has no codePrefix configured', async () => {
    const tx = makeTx({ codePrefix: null });
    const out = await allocateCustomerCode(tx, 'a1');
    expect(out).toBeNull();
    // Importantly: must NOT increment the counter in the no-prefix path —
    // otherwise sellers who toggle the prefix later would skip sequence
    // numbers.
    expect(tx.deliveryDayAndArea.update).not.toHaveBeenCalled();
  });

  it('returns null when the area itself is missing', async () => {
    const tx = makeTx(null);
    const out = await allocateCustomerCode(tx, 'missing');
    expect(out).toBeNull();
  });

  it('increments the sequence and returns the pre-increment value formatted', async () => {
    // Stored seq = 1 → update returns 2 → code uses seq=1 → "P0001".
    const tx = makeTx({ codePrefix: 'P' }, 2);
    const out = await allocateCustomerCode(tx, 'a1');

    expect(out).toBe('P0001');
    expect(tx.deliveryDayAndArea.update).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { nextCustomerSeq: { increment: 1 } },
      select: { nextCustomerSeq: true },
    });
  });

  it('respects a manually-set nextCustomerSeq (admin-reset flow)', async () => {
    // Mimics "seller pre-seeded P0001..P0042 and POSTed { next: 43 }":
    // stored=43, update returns 44, code uses 43 → "P0043".
    const tx = makeTx({ codePrefix: 'P' }, 44);
    expect(await allocateCustomerCode(tx, 'a1')).toBe('P0043');
  });
});
