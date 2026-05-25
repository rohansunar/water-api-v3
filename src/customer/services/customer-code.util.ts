import { Prisma } from '@prisma/client';

// Locked decision 3: `^[A-Za-z0-9-]{1,32}$` covers single-letter prefixes
// ("P0001"), multi-char ("PR0001"), and dashed forms ("A-1-0001").
export const CUSTOMER_CODE_REGEX = /^[A-Za-z0-9-]{1,32}$/;

// Locked decision 4: fixed 4-digit zero-padding. Per-seller padding is
// intentionally not configurable — keeps formatting predictable and
// keeps the helper one-line simple.
export const CUSTOMER_CODE_PAD = 4;

export function formatCustomerCode(prefix: string, seq: number): string {
  return `${prefix}${String(seq).padStart(CUSTOMER_CODE_PAD, '0')}`;
}

/**
 * Allocates the next `customerCode` for an area, atomically.
 *
 *  - Returns `null` if the area has no `codePrefix` configured (locked
 *    decision 5: auto-gen only fires when a prefix exists).
 *  - MUST be called inside a Prisma transaction so the
 *    `nextCustomerSeq` increment and the eventual `customer.create`
 *    commit together. Two concurrent callers get distinct sequence
 *    values because `{ increment: 1 }` runs as a single
 *    `UPDATE … RETURNING`; the `@@unique([sellerId, customerCode])`
 *    constraint is the belt-and-braces backstop.
 */
export async function allocateCustomerCode(
  tx: Prisma.TransactionClient,
  areaId: string,
): Promise<string | null> {
  const area = await tx.deliveryDayAndArea.findUnique({
    where: { id: areaId },
    select: { codePrefix: true },
  });
  if (!area?.codePrefix) return null;

  const updated = await tx.deliveryDayAndArea.update({
    where: { id: areaId },
    data: { nextCustomerSeq: { increment: 1 } },
    select: { nextCustomerSeq: true },
  });
  return formatCustomerCode(area.codePrefix, updated.nextCustomerSeq - 1);
}
