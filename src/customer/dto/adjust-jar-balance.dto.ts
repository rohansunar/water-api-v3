import { Type } from 'class-transformer';
import {
  IsInt,
  IsString,
  MaxLength,
  MinLength,
  NotEquals,
} from 'class-validator';

/**
 * Payload for the manual `Customer.jarBalance` adjustment endpoint
 * (Phase 6 of docs/jar-balance-implementation-phases.plan.md).
 *
 * WHY this exists: delivery / payment flows are the normal way `jarBalance`
 * moves. This DTO supports the rare "books-out-of-sync" repair case —
 * e.g. a seller backfilling pre-rollout balances, or correcting a
 * mis-recorded delivery that has already been billed and paid (so the
 * usual edit path no longer applies).
 *
 *  - `delta`  must be a NON-ZERO integer (a zero-delta carries no
 *             information and would just produce a meaningless audit row).
 *             Negative deltas are allowed: they decrement, e.g. when the
 *             customer is short of returned jars on paper but not in reality.
 *  - `reason` is mandatory free-text justification, kept on the audit log
 *             alongside `{ before, delta, after }` so a later auditor can
 *             see WHY the balance jumped without consulting a side channel.
 */
export class AdjustJarBalanceDto {
  @Type(() => Number)
  @IsInt({ message: 'delta must be an integer' })
  @NotEquals(0, { message: 'delta must be non-zero' })
  delta!: number;

  @IsString()
  @MinLength(1, { message: 'reason is required' })
  @MaxLength(500)
  reason!: string;
}
