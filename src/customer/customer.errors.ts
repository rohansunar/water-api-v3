import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

function hasCustomerCodeConstraint(
  err: Prisma.PrismaClientKnownRequestError,
): boolean {
  const target = err.meta?.target;
  if (Array.isArray(target) && target.includes('customerCode')) return true;

  const constraintFields = (err.meta as any)?.driverAdapterError?.cause
    ?.constraint?.fields;
  if (
    Array.isArray(constraintFields) &&
    constraintFields.some((f: string) => f.includes('customerCode'))
  ) {
    return true;
  }

  return false;
}

/**
 * Converts the Prisma P2002 raised by the `(sellerId, customerCode)`
 * unique constraint into a 409 ConflictException.
 *
 * Handles both the legacy `meta.target` shape (Prisma ≤ v5) and the
 * adapter-driven `meta.driverAdapterError.cause.constraint.fields`
 * shape introduced in Prisma v6+.
 *
 * Non-matching errors are returned untouched so the caller's `throw`
 * surfaces the original.
 */
export function translateCustomerCodeConflict(err: unknown): unknown {
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2002' &&
    hasCustomerCodeConstraint(err)
  ) {
    return new ConflictException(
      'Customer code already exists for this seller',
    );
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
    if (hasCustomerCodeConstraint(err)) {
      return 'customerCode already exists for this seller';
    }
    return 'duplicate value violates a unique constraint';
  }
  return err instanceof Error ? err.message : 'unknown error';
}
