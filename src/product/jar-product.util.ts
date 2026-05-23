import type { Prisma } from '@prisma/client';

/**
 * The system-managed "Empty Jar" product. There is exactly one per seller; it
 * is auto-created (never seller-created) and used to bill delivery
 * non-returned jars as ordinary `paymentType = BILL` sales.
 *
 * See docs/jar-sale-on-no-empty-return.plan.md.
 */
export const EMPTY_JAR_PRODUCT_NAME = 'Empty Jar';
export const EMPTY_JAR_DEFAULT_PRICE = 200;

/**
 * True when `name` collides with the reserved jar-product name. Case- and
 * whitespace-insensitive so a seller cannot sneak in a near-duplicate.
 */
export function isReservedJarName(name: string): boolean {
  return name.trim().toLowerCase() === EMPTY_JAR_PRODUCT_NAME.toLowerCase();
}

/**
 * Ensures the seller has their "Empty Jar" product. Idempotent: creates it only
 * when missing, so it is safe to call on every login. Accepts either the
 * `PrismaService` or a transaction client.
 */
export async function ensureEmptyJarProduct(
  db: Pick<Prisma.TransactionClient, 'product'>,
  sellerId: string,
): Promise<void> {
  const existing = await db.product.findFirst({
    where: { sellerId, isJarProduct: true },
    select: { id: true },
  });
  if (existing) return;

  await db.product.create({
    data: {
      sellerId,
      name: EMPTY_JAR_PRODUCT_NAME,
      price: EMPTY_JAR_DEFAULT_PRICE,
      isJarProduct: true,
    },
  });
}
