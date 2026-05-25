import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Converts the Prisma P2002 raised by the `(sellerId, customerCode)`
 * unique constraint into a 409 ConflictException. Mirrors the pattern
 * in delivery-day-and-area.errors.ts.
 *
 * Non-matching errors are returned untouched so the caller's `throw`
 * surfaces the original.
 */
export function translateCustomerCodeConflict(err: unknown): unknown {
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2002'
  ) {
    const target = err.meta?.target;
    if (Array.isArray(target) && target.includes('customerCode')) {
      return new ConflictException(
        'Customer code already exists for this seller',
      );
    }
  }
  return err;
}

/**
 * String form of the above — used by `bulkUploadCsv` to attach a
 * row-level reason without throwing.
 */
export function customerCodeConflictReason(err: unknown): string {
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2002'
  ) {
    const target = err.meta?.target;
    if (Array.isArray(target) && target.includes('customerCode')) {
      return 'customerCode already exists for this seller';
    }
    return 'duplicate value violates a unique constraint';
  }
  return err instanceof Error ? err.message : 'unknown error';
}
