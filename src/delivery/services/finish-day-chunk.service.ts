// FinishDayChunkService — chunk-level transactional worker step.
//
// WHY: The plan mandates "Per chunk opens its own short transaction (≤2s budget)".
//      Splitting chunk processing out of the BullMQ Processor class makes it
//      directly unit-testable without spinning up Redis.
//
// WHAT: Each `processChunk` call:
//        1. Selects up to N pending customers via Prisma `none:` (compiles to NOT EXISTS).
//        2. Builds delivery rows in memory (no per-row DB writes).
//        3. Single `delivery.createMany({ skipDuplicates: true })` insert.
//        4. Single `platformFeeLedgerEntry.createMany({ skipDuplicates: true })` insert.
//        5. ONE aggregated wallet upsert (sum of chunk fees).
//        6. ONE `auditLog.createMany` call.
//      All five DB writes share a single PG transaction with a short timeout.
//
// HOW: The unique constraints (`Delivery@@unique customerId+deliveryDate` and
//      `PlatformFeeLedgerEntry.dedupeKey @unique`) make this re-runnable.
//      A worker that crashes mid-chunk and restarts will hit those constraints,
//      `skipDuplicates: true` swallows them, and progress catches up.

import { randomUUID } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import {
  AuditAction,
  AuditEntityType,
  BatchJob,
  Customer,
  Delivery,
  Prisma,
} from '@prisma/client';
import { PlatformFeeService } from '../../platform-fee/services/platform-fee.service';
import { PrismaService } from '../../prisma/services/prisma.service';
import { deliverySnapshot } from '../../utils/audit-snapshot.util';
// Phase 3 of docs/jar-balance-implementation-phases.plan.md — the batch worker
// must keep Customer.jarBalance in lockstep with the bulk delivery insert.
import { netJarChange } from '../../utils/jar-balance.util';
import {
  FinishDayOverride,
  parseOverrides,
  resolveDeliveryPlan,
} from '../finish-day-plan.util';

export interface ProcessChunkResult {
  processed: number;
  // `done` = true means there were 0 pending customers, so the worker can stop looping.
  done: boolean;
}

@Injectable()
export class FinishDayChunkService {
  private readonly logger = new Logger(FinishDayChunkService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platformFee: PlatformFeeService,
  ) {}

  // Process ONE chunk of pending customers for this BatchJob.
  // Returns `done: true` when no pending customers remain so the worker stops.
  async processChunk(
    job: BatchJob,
    chunkSize: number,
  ): Promise<ProcessChunkResult> {
    // 1) Pick up to N pending customers (NOT EXISTS via Prisma `none:`).
    //    isActive is re-checked HERE on every chunk, not just at job-start —
    //    that handles the "customer was soft-deleted mid-batch" failure mode.
    const pending = await this.prisma.customer.findMany({
      where: {
        sellerId: job.sellerId,
        isActive: true,
        deliveryDayAndAreaId: job.deliveryDayAndAreaId!,
        deliveries: { none: { deliveryDate: job.deliveryDate } },
      },
      take: chunkSize,
    });

    if (pending.length === 0) {
      return { processed: 0, done: true };
    }

    // 2) Build rows OUTSIDE the transaction to keep the TX short.
    //    Parse the seller's per-customer overrides ONCE per chunk (not per
    //    row) so applying them stays O(n), not O(n²).
    const overrideMap = parseOverrides(job.overrides);
    const rows = pending.map((c) =>
      this.buildDeliveryRow(
        job,
        c,
        job.deliveryFeePct,
        overrideMap.get(c.id),
      ),
    );

    // Sum chunk fees once so the wallet only takes ONE row lock per chunk.
    const chunkFeeTotal = rows.reduce<Prisma.Decimal>(
      (sum, r) => sum.plus(r.platformFeeAmount),
      new Prisma.Decimal(0),
    );

    // Group jar-balance deltas per customer (pure JS, kept outside the TX).
    // In normal operation pending customers appear at most once per chunk, so
    // the map size === number of UPDATE statements we'll fire inside the TX.
    // Grouping is defensive — keeps the formula correct even if a future
    // refactor allows multiple rows per customer per chunk.
    const balanceDeltaByCustomer = new Map<string, number>();
    for (const r of rows) {
      const delta = netJarChange({
        quantity: r.quantity,
        emptyReturned: r.emptyReturned,
        isSkipped: r.isSkipped,
      });
      if (delta === 0) continue;
      balanceDeltaByCustomer.set(
        r.customerId,
        (balanceDeltaByCustomer.get(r.customerId) ?? 0) + delta,
      );
    }

    // 3) Per-chunk transaction. Short timeout — if it can't finish in 5s,
    //    something is wrong and we WANT it to error so BullMQ can retry.
    await this.prisma.$transaction(
      async (tx) => {
        const ids = rows.map((r) => r.id);

        // Bulk insert deliveries. skipDuplicates makes retries safe against
        // the Delivery (customerId, deliveryDate) unique constraint. The
        // returned `count` is reused below as a retry-safe gate for the
        // jarBalance updates (no per-row dedupeKey available there).
        const insertResult = await tx.delivery.createMany({
          data: rows,
          skipDuplicates: true,
        });

        // Bulk insert ledger entries. Each carries dedupeKey =
        // `delivery:charge:{deliveryId}` for retry safety.
        const ledgerRows = rows
          .filter((r) => !r.platformFeeAmount.isZero())
          .map((r) => ({
            sellerId: job.sellerId,
            kind: 'DELIVERY_CHARGE' as const,
            amount: r.platformFeeAmount,
            deliveryId: r.id,
            batchJobId: job.id,
            dedupeKey: `delivery:charge:${r.id}`,
          }));
        if (ledgerRows.length > 0) {
          await tx.platformFeeLedgerEntry.createMany({
            data: ledgerRows,
            skipDuplicates: true,
          });
        }

        // One aggregate wallet update. Decimal `increment` is safe under
        // concurrency (PG row lock), and we collapse 5000 row-updates into 1.
        if (!chunkFeeTotal.isZero()) {
          await tx.sellerWallet.upsert({
            where: { sellerId: job.sellerId },
            create: { sellerId: job.sellerId, balance: chunkFeeTotal },
            update: { balance: { increment: chunkFeeTotal } },
          });
        }

        // Apply Customer.jarBalance deltas. Gated on insertResult.count > 0:
        //  - count === 0 → every row was a duplicate (full retry of an
        //    already-processed chunk) → skip to avoid double counting.
        //  - count > 0 → at least one new delivery landed → apply deltas.
        //    A partial-skip (0 < count < rows.length) shouldn't happen given
        //    the `pending` filter excludes customers that already have a row
        //    for the date; if it does, we WARN so an operator can investigate.
        if (insertResult.count > 0) {
          if (insertResult.count < rows.length) {
            this.logger.warn(
              `BatchJob ${job.id}: delivery.createMany inserted ${insertResult.count}/${rows.length} rows — partial dedup detected; jarBalance deltas may double-apply for the surviving rows.`,
            );
          }
          for (const [customerId, delta] of balanceDeltaByCustomer) {
            await tx.customer.update({
              where: { id: customerId },
              data: { jarBalance: { increment: delta } },
            });
          }
        }

        // One audit insert per chunk (not per row). The Delivery table itself
        // is the row-level record; this audit log row links the batch.
        await tx.auditLog.createMany({
          data: ids.map((id, idx) => ({
            sellerId: job.sellerId,
            entityType: AuditEntityType.DELIVERY,
            entityId: id,
            action: AuditAction.CREATED,
            actorRole: job.actorRole,
            actorId: job.actorId,
            snapshot: deliverySnapshot(
              this.toSnapshotInput(rows[idx], job),
            ) as unknown as Prisma.InputJsonValue,
          })),
        });
      },
      { timeout: 8_000, maxWait: 5_000 },
    );

    return { processed: pending.length, done: false };
  }

  // PRIVATE HELPERS ----------------------------------------------------------

  // Pre-generate the delivery row (including ID) so we can use the SAME ID for
  // the ledger row's dedupeKey AND the audit log entry without an extra round-trip.
  private buildDeliveryRow(
    job: BatchJob,
    customer: Customer,
    feePct: Prisma.Decimal,
    override?: FinishDayOverride,
  ): {
    id: string;
    sellerId: string;
    customerId: string;
    riderId: string | null;
    batchJobId: string;
    deliveryDate: Date;
    quantity: number;
    emptyReturned: number;
    isSkipped: boolean;
    unitPrice: Prisma.Decimal;
    platformFeePct: Prisma.Decimal;
    platformFeeAmount: Prisma.Decimal;
  } {
    // No override → identical to legacy behaviour (qty = defaultQuantity,
    // emptyReturned = qty, not skipped). With an override, the seller's
    // reviewed plan wins. A skipped row is qty 0 → fee 0.
    const { quantity, emptyReturned, isSkipped } = resolveDeliveryPlan(
      customer.defaultQuantity,
      override,
    );
    const platformFeeAmount = this.platformFee.feeFor(
      customer.pricePerJar.mul(quantity),
      feePct,
    );
    return {
      id: randomUUID(),
      sellerId: job.sellerId,
      customerId: customer.id,
      riderId: job.riderId ?? null,
      batchJobId: job.id,
      deliveryDate: job.deliveryDate,
      quantity,
      emptyReturned,
      isSkipped,
      unitPrice: customer.pricePerJar,
      platformFeePct: feePct,
      platformFeeAmount,
    };
  }

  // The audit-snapshot util expects a Delivery shape. We feed it our pre-built
  // row plus a synthetic createdAt — keeps the helper reusable without forcing
  // the worker to re-query freshly inserted rows.
  private toSnapshotInput(
    row: ReturnType<FinishDayChunkService['buildDeliveryRow']>,
    job: BatchJob,
  ): Delivery {
    return {
      ...row,
      createdAt: job.startedAt ?? job.createdAt,
    };
  }
}
