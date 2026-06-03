import {
  computePreviewHash,
  normalizeOverrides,
  parseOverrides,
  resolveDeliveryPlan,
} from 'src/delivery/finish-day-plan.util';

describe('finish-day-plan.util', () => {
  describe('resolveDeliveryPlan', () => {
    it('falls back to legacy behaviour with no override', () => {
      expect(resolveDeliveryPlan(3)).toEqual({
        quantity: 3,
        emptyReturned: 3,
        isSkipped: false,
      });
    });

    it('applies an explicit quantity, defaulting emptyReturned to it', () => {
      expect(resolveDeliveryPlan(3, { customerId: 'c1', quantity: 5 })).toEqual(
        { quantity: 5, emptyReturned: 5, isSkipped: false },
      );
    });

    it('keeps a separate emptyReturned when provided', () => {
      expect(
        resolveDeliveryPlan(3, {
          customerId: 'c1',
          quantity: 5,
          emptyReturned: 2,
        }),
      ).toEqual({ quantity: 5, emptyReturned: 2, isSkipped: false });
    });

    it('forces quantity 0 when skipped', () => {
      expect(
        resolveDeliveryPlan(3, { customerId: 'c1', isSkipped: true }),
      ).toEqual({ quantity: 0, emptyReturned: 0, isSkipped: true });
    });

    it('still allows empties on a skipped row', () => {
      expect(
        resolveDeliveryPlan(3, {
          customerId: 'c1',
          isSkipped: true,
          emptyReturned: 4,
        }),
      ).toEqual({ quantity: 0, emptyReturned: 4, isSkipped: true });
    });
  });

  describe('parseOverrides', () => {
    it('returns an empty map for non-array / junk input', () => {
      expect(parseOverrides(null).size).toBe(0);
      expect(parseOverrides('nope').size).toBe(0);
      expect(parseOverrides([{ nope: true }, 42, null]).size).toBe(0);
    });

    it('drops no-op entries (only a customerId, nothing changed)', () => {
      expect(parseOverrides([{ customerId: 'c1' }]).size).toBe(0);
    });

    it('dedupes by customerId, last effective entry wins', () => {
      const map = parseOverrides([
        { customerId: 'c1', quantity: 1 },
        { customerId: 'c1', quantity: 9 },
      ]);
      expect(map.get('c1')).toEqual({ customerId: 'c1', quantity: 9 });
    });

    it('clamps negative / fractional numbers to a non-negative int', () => {
      const map = parseOverrides([
        { customerId: 'c1', quantity: -3, emptyReturned: 2.9 },
      ]);
      expect(map.get('c1')).toEqual({
        customerId: 'c1',
        quantity: 0,
        emptyReturned: 2,
      });
    });
  });

  describe('normalizeOverrides', () => {
    it('strips no-ops and dedupes', () => {
      expect(
        normalizeOverrides([
          { customerId: 'c1' },
          { customerId: 'c2', isSkipped: true },
          { customerId: 'c2', quantity: 4 },
        ]),
      ).toEqual([{ customerId: 'c2', quantity: 4 }]);
    });

    it('returns [] for undefined / empty', () => {
      expect(normalizeOverrides()).toEqual([]);
      expect(normalizeOverrides([])).toEqual([]);
    });
  });

  describe('computePreviewHash', () => {
    const base = {
      deliveryDate: '2026-05-20',
      pairs: [
        ['c1', 2],
        ['c2', 3],
      ] as Array<[string, number]>,
    };

    it('is stable regardless of pair order', () => {
      const a = computePreviewHash(base);
      const b = computePreviewHash({
        deliveryDate: '2026-05-20',
        pairs: [
          ['c2', 3],
          ['c1', 2],
        ],
      });
      expect(a).toBe(b);
    });

    it('changes when a default quantity changes', () => {
      const a = computePreviewHash(base);
      const b = computePreviewHash({
        deliveryDate: '2026-05-20',
        pairs: [
          ['c1', 2],
          ['c2', 99],
        ],
      });
      expect(a).not.toBe(b);
    });

    it('changes when the date changes', () => {
      expect(computePreviewHash(base)).not.toBe(
        computePreviewHash({ ...base, deliveryDate: '2026-05-21' }),
      );
    });

    it('changes when a customer is added or removed (count)', () => {
      const a = computePreviewHash(base);
      const b = computePreviewHash({
        deliveryDate: '2026-05-20',
        pairs: [
          ['c1', 2],
          ['c2', 3],
          ['c3', 1],
        ],
      });
      expect(a).not.toBe(b);
    });
  });
});
