// FinishDayProcessor — BullMQ worker that drains the `delivery-finish-day` queue.
//
// WHY: Phase 2 of the high-scale plan requires the HTTP layer to return 202
//      immediately. The actual delivery + ledger + audit writes happen here,
//      out-of-band, chunked in groups of 500.
//
// WHAT: For each job:
//        1. Flip BatchJob → RUNNING, set startedAt.
//        2. Loop calling `FinishDayChunkService.processChunk` until done.
//        3. After every chunk: tiny independent TX that bumps `processedCustomers`.
//        4. On chunk failure: bump `failedCustomers`, log, continue to next chunk
//           (per plan: "rather than aborting the whole job"). BullMQ-level retries
//           handle catastrophic failures.
//        5. On clean completion: flip → COMPLETED, set completedAt.
//
// HOW: The Worker instance is created in onModuleInit using a dedicated Redis
//      connection (BullMQ requires separate connection for blocking calls).
//      Concurrency is capped via FINISH_DAY_WORKER_CONCURRENCY (2 — see plan).
//      The worker is opt-in via WORKERS_ENABLED env so tests / dev shells can
//      run without Redis attached.

import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { BatchJobStatus } from '@prisma/client';
import { Job, Worker } from 'bullmq';
import { PrismaService } from '../../prisma/services/prisma.service';
import {
  FINISH_DAY_CHUNK_SIZE,
  FINISH_DAY_QUEUE,
  FINISH_DAY_WORKER_CONCURRENCY,
} from '../../queue/queue.constants';
import { FinishDayJobPayload } from '../../queue/queue.types';
import { RedisConnectionService } from '../../queue/services/redis-connection.service';
import { FinishDayChunkService } from './finish-day-chunk.service';

@Injectable()
export class FinishDayProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FinishDayProcessor.name);
  private worker?: Worker<FinishDayJobPayload>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisConnectionService,
    private readonly chunks: FinishDayChunkService,
  ) {}

  onModuleInit() {
    // Workers are optional in single-process dev mode. Set WORKERS_ENABLED=false
    // to run the API without booting the BullMQ worker (e.g. when iterating on
    // a separate worker process or in CI).
    if (process.env.WORKERS_ENABLED === 'false') {
      this.logger.warn(
        'FinishDayProcessor disabled via WORKERS_ENABLED=false — jobs will queue but not run',
      );
      return;
    }

    this.worker = new Worker<FinishDayJobPayload>(
      FINISH_DAY_QUEUE,
      (job) => this.process(job),
      {
        connection: this.redis.create(),
        concurrency: FINISH_DAY_WORKER_CONCURRENCY,
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.error(
        `Job ${job?.id} failed (attempts=${job?.attemptsMade}): ${err.message}`,
      );
    });
    this.worker.on('completed', (job) => {
      this.logger.log(`Job ${job.id} completed`);
    });
  }

  // Main job handler. Runs inside the BullMQ Worker — must NOT throw lightly,
  // because that triggers retries and the visible RUNNING → QUEUED flip-flop.
  async process(job: Job<FinishDayJobPayload>): Promise<void> {
    const { batchJobId } = job.data;

    // 1) Re-load the BatchJob row. Single source of truth — the BullMQ payload
    //    is a pointer; the DB row is authoritative.
    const batch = await this.prisma.batchJob.findUnique({
      where: { id: batchJobId },
    });
    if (!batch) {
      this.logger.error(`BatchJob ${batchJobId} not found — dropping job`);
      return;
    }

    // Already finished? Likely BullMQ re-delivered after a graceful shutdown.
    if (
      batch.status === BatchJobStatus.COMPLETED ||
      batch.status === BatchJobStatus.CANCELLED
    ) {
      this.logger.warn(`Skipping job ${batchJobId} — already ${batch.status}`);
      return;
    }

    // 2) Flip to RUNNING. Tiny independent TX so progress is visible immediately.
    const running = await this.prisma.batchJob.update({
      where: { id: batchJobId },
      data: {
        status: BatchJobStatus.RUNNING,
        ...(batch.startedAt ? {} : { startedAt: new Date() }),
      },
    });

    // 3) Chunk loop. Each iteration handles up to FINISH_DAY_CHUNK_SIZE customers
    //    and uses its OWN short transaction internally.
    let totalProcessed = 0;
    let totalFailed = 0;
    let chunkIndex = 0;

    // We use the freshly-read `running` row (with deliveryFeePct snapshot,
    // riderId, etc.) for every chunk — same snapshot, no mid-batch drift.

    while (true) {
      chunkIndex += 1;
      try {
        const { processed, done } = await this.chunks.processChunk(
          running,
          FINISH_DAY_CHUNK_SIZE,
        );

        if (done) break;

        totalProcessed += processed;

        // Independent TX so progress is visible to pollers even if a later
        // chunk crashes. We never wrap progress in the chunk's own TX.
        await this.prisma.batchJob.update({
          where: { id: batchJobId },
          data: { processedCustomers: { increment: processed } },
        });

        this.logger.log(
          `BatchJob ${batchJobId} chunk #${chunkIndex} processed=${processed} total=${totalProcessed}`,
        );
      } catch (err) {
        // Per plan: "On chunk failure, increments failedCustomers, logs the
        // chunk index ..., and continues to next chunk rather than aborting".
        // The next chunk's NOT EXISTS query will skip already-inserted rows
        // and either succeed or re-throw — eventually the loop terminates
        // (either done=true or the worker gives up after N consecutive throws).
        totalFailed += 1;
        const message =
          err instanceof Error ? err.message : 'unknown chunk error';
        this.logger.error(
          `BatchJob ${batchJobId} chunk #${chunkIndex} failed: ${message}`,
        );
        await this.prisma.batchJob.update({
          where: { id: batchJobId },
          data: {
            failedCustomers: { increment: 1 },
            lastError: message.slice(0, 500),
          },
        });
        // Safety valve — three consecutive chunk failures escalates to a
        // BullMQ retry (which re-runs the whole job, idempotent by design).
        if (totalFailed >= 3) {
          throw new Error(
            `Aborting batch ${batchJobId} after ${totalFailed} chunk failures`,
          );
        }
      }
    }

    // 4) Mark COMPLETED. processedCustomers is already accurate via increments.
    await this.prisma.batchJob.update({
      where: { id: batchJobId },
      data: {
        status: BatchJobStatus.COMPLETED,
        completedAt: new Date(),
      },
    });

    this.logger.log(
      `BatchJob ${batchJobId} done — processed=${totalProcessed} failed=${totalFailed}`,
    );
  }

  async onModuleDestroy() {
    await this.worker?.close().catch(() => undefined);
  }
}
