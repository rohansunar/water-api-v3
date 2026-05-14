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
// HOW: Heavy lifting is done in the WORKER (FinishDayProcessor). This file only
//      writes one row and enqueues one job — must remain fast and side-effect light.

import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { BatchJob, BatchJobStatus, BatchJobType } from '@prisma/client';
import { AuditActor } from '../../audit-log/audit-log.types';
import { PlatformFeeService } from '../../platform-fee/services/platform-fee.service';
import { PrismaService } from '../../prisma/services/prisma.service';
import { FinishDayQueueService } from '../../queue/services/finish-day-queue.service';
import { dayStart as toDayStart } from '../../utils/date-range.util';
import { FinishDayDto } from '../dto/finish-day.dto';

export interface EnqueueFinishDayResult {
  batchJobId: string;
  status: BatchJobStatus;
  totalCustomers: number;
  processedCustomers: number;
  failedCustomers: number;
  deliveryDate: string;
  duplicate: boolean;
}

@Injectable()
export class FinishDayBatchService {
  private readonly logger = new Logger(FinishDayBatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platformFee: PlatformFeeService,
    private readonly queue: FinishDayQueueService,
  ) {}

  // Entry point called by the controller. Returns immediately after enqueue.
  // The mobile client polls `getStatus(...)` until `COMPLETED` / `FAILED`.
  async enqueue(
    sellerId: string,
    dto: FinishDayDto,
    actor: AuditActor,
  ): Promise<EnqueueFinishDayResult> {
    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);

    // 1) Idempotency short-circuit: if the client retried with the same key,
    //    return the existing job state — never create a second BatchJob.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.batchJob.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        // Belt-and-suspenders: a duplicate enqueue is a no-op on the BullMQ
        // side too (we use batchJobId as the bull jobId).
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

    // 2) Backpressure check (Phase 3 hint, implemented now): never let a seller
    //    queue a second job for the SAME date when one is already running. The
    //    409 prevents the obvious "double-tap the button" failure mode.
    const deliveryDate = this.resolveDeliveryDate(dto);
    const inFlight = await this.prisma.batchJob.findFirst({
      where: {
        sellerId,
        deliveryDate,
        deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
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

    // 4) Cheap COUNT for the initial totalCustomers shown on the progress bar.
    //    We accept that the worker may see a slightly different number when it
    //    re-queries (customer toggled isActive mid-flight). Worker overwrites
    //    totalCustomers on the first chunk if needed.
    const totalCustomers = await this.countPending(
      sellerId,
      deliveryDate,
      dto.deliveryDayAndAreaId,
    );

    // 5) Atomic write of the BatchJob row + enqueue. Order matters: the row
    //    MUST exist before the BullMQ job fires, otherwise the worker can't
    //    look it up. We commit the row first, then enqueue.
    const job = await this.prisma.batchJob.create({
      data: {
        sellerId,
        deliveryDate,
        type: BatchJobType.FINISH_DAY,
        status: BatchJobStatus.QUEUED,
        deliveryFeePct,
        deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
        ...(dto.riderId ? { riderId: dto.riderId } : {}),
        actorRole: actor.role,
        actorId: actor.id,
        totalCustomers,
        ...(dto.idempotencyKey ? { idempotencyKey: dto.idempotencyKey } : {}),
      },
    });

    await this.queue.enqueue({
      batchJobId: job.id,
      sellerId,
      deliveryDate: this.toIso(deliveryDate),
      deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
      ...(dto.riderId ? { riderId: dto.riderId } : {}),
      actorRole: actor.role,
      actorId: actor.id,
    });

    this.logger.log(
      `Queued finish-day batchJobId=${job.id} seller=${sellerId} pending=${totalCustomers}`,
    );

    return this.toResult(job, /* duplicate */ false);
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

  // PRIVATE HELPERS ----------------------------------------------------------

  // Count customers that DON'T yet have a delivery for the target date.
  // Uses Prisma's `none:` which compiles to a NOT EXISTS sub-query under the
  // hood — matches the plan's "ALWAYS USE NOT EXISTS" rule.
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

  // dto.deliveryDate (when supplied) wins so the mobile client can drive the
  // business date explicitly. Falls back to server "today" (UTC midnight) for
  // back-compat with clients that haven't been updated yet.
  private resolveDeliveryDate(dto: FinishDayDto): Date {
    if (dto.deliveryDate) return toDayStart(dto.deliveryDate);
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
