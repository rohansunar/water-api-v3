import { IsInt, Min } from 'class-validator';

/**
 * Body for `PATCH …/:id/customer-code-seq` — manually sets the area's
 * next `customerCode` sequence number.
 *
 * Typical use: a seller seeded existing Excel codes (P0001..P0042) and
 * wants the next auto-allocation to start at 43, so they POST { next: 43 }.
 * The allocator increments AFTER reading, so `next` is the value the next
 * generated code will use.
 */
export class SetCustomerCodeSeqDto {
  @IsInt()
  @Min(1)
  next!: number;
}
