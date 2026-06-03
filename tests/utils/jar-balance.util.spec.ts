import { netJarChange } from 'src/utils/jar-balance.util';

// Pure-function spec for the jar-balance formula. Lives next to the util so a
// future bugfix only needs to touch two files (the util + this spec).

describe('netJarChange', () => {
  it('returns delivered minus returned for a normal delivery', () => {
    expect(
      netJarChange({ quantity: 3, emptyReturned: 1, isSkipped: false }),
    ).toBe(2);
  });

  it('returns 0 for a balanced delivery', () => {
    expect(
      netJarChange({ quantity: 2, emptyReturned: 2, isSkipped: false }),
    ).toBe(0);
  });

  it('returns a negative number when more empties came back than were delivered', () => {
    expect(
      netJarChange({ quantity: 1, emptyReturned: 4, isSkipped: false }),
    ).toBe(-3);
  });

  it('returns 0 when the delivery is skipped, regardless of qty/returned values', () => {
    // Defensive: callers may pass stale numbers on a skipped row; the helper
    // collapses them to 0 so jarBalance never moves for a skipped delivery.
    expect(
      netJarChange({ quantity: 9, emptyReturned: 0, isSkipped: true }),
    ).toBe(0);
  });
});
