// FinishDayBatchService — Phase 2 of the high-scale delivery plan.
//
// WHY: The synchronous finish-day path (DeliveryService.finishDay) opens one
//      Prisma transaction for up to 5000 customers and times out. Phase 2 moves
//      that workload off the request path entirely:
//        HTTP -> create BatchJob row + enqueue BullMQ job -> 202 -> worker chunks.
//
// WHAT: This service is the PRODUCER. It:
//        1. Validates rider ownership.
//        2. Resolves the idempotency-key short-circuit (return existing BatchJob).
//        3. Counts "pending" customers via NOT EXISTS so we can show totals.
//        4. Snapshots the active deliveryFeePct onto the BatchJob row.
//        5. Inserts the BatchJob and enqueues the BullMQ job.
//        6. Exposes a `getStatus` poller for the mobile client.
//
//      Phase 1 adds `confirm()` — the write half of Preview→Confirm. It does a
//      previewHash staleness check, then enqueues through the SAME path with
//      the seller's per-customer overrides persisted on the BatchJob.
//
// HOW: Heavy lifting is done in the WORKER (FinishDayProcessor). This file only
//      writes one row and enqueues one job — must remain fast and side-effect light.

import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  BatchJob,
  BatchJobStatus,
  BatchJobType,
  Prisma,
} from '@prisma/client';
import { AuditActor } from '../../audit-log/audit-log.types';
import { PlatformFeeService } from '../../platform-fee/services/platform-fee.service';
import { PrismaService } from '../../prisma/services/prisma.service';
import { FinishDayQueueService } from '../../queue/services/finish-day-queue.service';
import { dayStart as toDayStart } from '../../utils/date-range.util';
import { FinishDayDto } from '../dto/finish-day.dto';
import { FinishDayConfirmDto } from '../dto/finish-day-confirm.dto';
import {
  FinishDayOverride,
  computePreviewHash,
  normalizeOverrides,
} from '../finish-day-plan.util';

export interface EnqueueFinishDayResult {
  batchJobId: string;
  status: BatchJobStatus;
  totalCustomers: number;
  processedCustomers: number;
  failedCustomers: number;
  deliveryDate: string;
  duplicate: boolean;
}

interface EnqueueParams {
  sellerId: string;
  deliveryDayAndAreaId: string;
  deliveryDate?: string;
  riderId?: string;
  idempotencyKey?: string;
  actor: AuditActor;
  overrides?: FinishDayOverride[];
}

@Injectable()
export class FinishDayBatchService {
  private readonly logger = new Logger(FinishDayBatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platformFee: PlatformFeeService,
    private readonly queue: FinishDayQueueService,
  ) {}

  // Legacy / direct entry point (POST /finish-day). Unchanged behaviour: no
  // overrides, records every pending customer at their default quantity.
  async enqueue(
    sellerId: string,
    dto: FinishDayDto,
    actor: AuditActor,
  ): Promise<EnqueueFinishDayResult> {
    return this.enqueueInternal({
      sellerId,
      deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
      ...(dto.deliveryDate ? { deliveryDate: dto.deliveryDate } : {}),
      ...(dto.riderId ? { riderId: dto.riderId } : {}),
      ...(dto.idempotencyKey ? { idempotencyKey: dto.idempotencyKey } : {}),
      actor,
    });
  }

  // Phase 1 Preview→Confirm, WRITE half. Recomputes the preview hash from the
  // CURRENT targeting set; if it drifted (customer added/removed/edited) the
  // seller's reviewed plan is stale → 409 PREVIEW_STALE, forcing a re-preview.
  async confirm(
    sellerId: string,
    dto: FinishDayConfirmDto,
    actor: AuditActor,
  ): Promise<EnqueueFinishDayResult> {
    const deliveryDate = this.resolveDeliveryDate(dto.deliveryDate);
    const deliveryDateIso = this.toIso(deliveryDate);

    console.log("Confirmation");

    const pairs = await this.currentPlanPairs(
      sellerId,
      dto.deliveryDayAndAreaId,
      deliveryDate,
    );
    const currentHash = computePreviewHash({
      deliveryDate: deliveryDateIso,
      pairs,
    });
    if (currentHash !== dto.previewHash) {
      throw new ConflictException({
        message:
          'The customer list changed since you reviewed it. Re-check before confirming.',
        code: 'PREVIEW_STALE',
      });
    }

    return this.enqueueInternal({
      sellerId,
      deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
      ...(dto.deliveryDate ? { deliveryDate: dto.deliveryDate } : {}),
      ...(dto.idempotencyKey ? { idempotencyKey: dto.idempotencyKey } : {}),
      actor,
      overrides: normalizeOverrides(dto.overrides),
    });
  }

  // Poller for the mobile client. Returns the live counters so the UI can
  // render a progress bar. Throws 404 if seller does not own the job.
  async getStatus(
    sellerId: string,
    batchJobId: string,
  ): Promise<EnqueueFinishDayResult> {
    const job = await this.prisma.batchJob.findFirst({
      where: { id: batchJobId, sellerId },
    });
    if (!job) throw new NotFoundException('Batch job not found');
    return this.toResult(job, false);
  }

  // SHARED ENQUEUE PATH ------------------------------------------------------
  // Returns immediately after enqueue. The client polls getStatus(...) until
  // COMPLETED / FAILED / CANCELLED.
  private async enqueueInternal(
    params: EnqueueParams,
  ): Promise<EnqueueFinishDayResult> {
    const { sellerId, deliveryDayAndAreaId, actor } = params;
    if (params.riderId) await this.assertRiderInSeller(sellerId, params.riderId);

    // 1) Idempotency short-circuit: a retry with the same key returns the
    //    existing job (with its original overrides) — never a second BatchJob.
    if (params.idempotencyKey) {
      const existing = await this.prisma.batchJob.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existing) {
        await this.queue.enqueue({
          batchJobId: existing.id,
          sellerId: existing.sellerId,
          deliveryDate: this.toIso(existing.deliveryDate),
          deliveryDayAndAreaId: existing.deliveryDayAndAreaId!,
          ...(existing.riderId ? { riderId: existing.riderId } : {}),
          actorRole: existing.actorRole,
          actorId: existing.actorId,
        });
        return this.toResult(existing, /* duplicate */ true);
      }
    }

    // 2) Backpressure: never queue a second job for the same date/area while
    //    one is QUEUED/RUNNING. Prevents the double-tap failure mode.
    const deliveryDate = this.resolveDeliveryDate(params.deliveryDate);
    const inFlight = await this.prisma.batchJob.findFirst({
      where: {
        sellerId,
        deliveryDate,
        deliveryDayAndAreaId,
        status: { in: [BatchJobStatus.QUEUED, BatchJobStatus.RUNNING] },
      },
      select: { id: true },
    });
    if (inFlight) {
      throw new ConflictException({
        message: 'A finish-day job is already running for this date/area',
        batchJobId: inFlight.id,
      });
    }

    // 3) Snapshot fee% at job start so chunks don't drift if admin edits fees.
    const { deliveryFeePct } = await this.platformFee.getActive();

    // 4) Cheap COUNT for the initial progress bar total. The worker overwrites
    //    it on the first chunk if customers toggled isActive mid-flight.
    const totalCustomers = await this.countPending(
      sellerId,
      deliveryDate,
      deliveryDayAndAreaId,
    );

    const overrides =
      params.overrides && params.overrides.length > 0
        ? params.overrides
        : undefined;

    // 5) Write the BatchJob row, THEN enqueue (the row must exist before the
    //    worker can look it up).
    const job = await this.prisma.batchJob.create({
      data: {
        sellerId,
        deliveryDate,
        type: BatchJobType.FINISH_DAY,
        status: BatchJobStatus.QUEUED,
        deliveryFeePct,
        deliveryDayAndAreaId,
        ...(params.riderId ? { riderId: params.riderId } : {}),
        actorRole: actor.role,
        actorId: actor.id,
        totalCustomers,
        ...(params.idempotencyKey
          ? { idempotencyKey: params.idempotencyKey }
          : {}),
        ...(overrides
          ? {
              overrides: overrides as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
    });

    await this.queue.enqueue({
      batchJobId: job.id,
      sellerId,
      deliveryDate: this.toIso(deliveryDate),
      deliveryDayAndAreaId,
      ...(params.riderId ? { riderId: params.riderId } : {}),
      actorRole: actor.role,
      actorId: actor.id,
    });

    this.logger.log(
      `Queued finish-day batchJobId=${job.id} seller=${sellerId} pending=${totalCustomers} overrides=${overrides?.length ?? 0}`,
    );

    return this.toResult(job, /* duplicate */ false);
  }

  // PRIVATE HELPERS ----------------------------------------------------------

  // [customerId, defaultQuantity] for every customer finish-day WOULD target.
  // Same predicate as the preview + chunk worker so the hash is comparable.
  private async currentPlanPairs(
    sellerId: string,
    deliveryDayAndAreaId: string,
    deliveryDate: Date,
  ): Promise<Array<[string, number]>> {
    const rows = await this.prisma.customer.findMany({
      where: {
        sellerId,
        isActive: true,
        deliveryDayAndAreaId,
        deliveries: { none: { deliveryDate } },
      },
      select: { id: true, defaultQuantity: true },
    });
    return rows.map((r) => [r.id, r.defaultQuantity]);
  }

  // Count customers that DON'T yet have a delivery for the target date.
  // Prisma `none:` compiles to NOT EXISTS — matches the plan's targeting rule.
  private countPending(
    sellerId: string,
    deliveryDate: Date,
    deliveryDayAndAreaId: string,
  ): Promise<number> {
    return this.prisma.customer.count({
      where: {
        sellerId,
        isActive: true,
        deliveryDayAndAreaId,
        deliveries: { none: { deliveryDate } },
      },
    });
  }

  // Explicit business date wins (client drives it to avoid the server-TZ bug);
  // otherwise server "today" at UTC midnight for back-compat.
  private resolveDeliveryDate(deliveryDate?: string): Date {
    if (deliveryDate) return toDayStart(deliveryDate);
    const now = new Date();
    return new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
  }

  private async assertRiderInSeller(sellerId: string, riderId: string) {
    const rider = await this.prisma.rider.findFirst({
      where: { id: riderId, sellerId },
      select: { id: true },
    });
    if (!rider) throw new NotFoundException('Rider not found');
  }

  private toIso(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private toResult(job: BatchJob, duplicate: boolean): EnqueueFinishDayResult {
    return {
      batchJobId: job.id,
      status: job.status,
      totalCustomers: job.totalCustomers,
      processedCustomers: job.processedCustomers,
      failedCustomers: job.failedCustomers,
      deliveryDate: this.toIso(job.deliveryDate),
      duplicate,
    };
  }
}
