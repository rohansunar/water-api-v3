// FinishDayQueueService — producer side of the `delivery-finish-day` queue.
// WHY: The HTTP layer must not run bulk DB work synchronously. This service
//      enqueues a job carrying ONLY the `batchJobId` + minimal context; the
//      worker re-queries the DB. Keeps payload small and keeps the worker
//      authoritative on state.
// HOW: One BullMQ Queue instance per process, opened on module init, closed on
//      module destroy. `enqueue()` uses `jobId = batchJobId` so a retry of the
//      same HTTP call (idempotency-key collision → existing BatchJob) does not
//      double-enqueue.

import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import {
  FINISH_DAY_JOB_ATTEMPTS,
  FINISH_DAY_JOB_BACKOFF_MS,
  FINISH_DAY_QUEUE,
} from '../queue.constants';
import { FinishDayJobPayload } from '../queue.types';
import { RedisConnectionService } from './redis-connection.service';

@Injectable()
export class FinishDayQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FinishDayQueueService.name);
  private queue!: Queue<FinishDayJobPayload>;

  constructor(private readonly redis: RedisConnectionService) {}

  onModuleInit() {
    this.queue = new Queue<FinishDayJobPayload>(FINISH_DAY_QUEUE, {
      connection: this.redis.getSharedConnection(),
      defaultJobOptions: {
        attempts: FINISH_DAY_JOB_ATTEMPTS,
        backoff: { type: 'exponential', delay: FINISH_DAY_JOB_BACKOFF_MS },
        // Keep completed jobs briefly for ops visibility, then auto-prune.
        removeOnComplete: { age: 3_600, count: 1_000 },
        removeOnFail: { age: 24 * 3_600 },
      },
    });
  }

  // Enqueue a finish-day job. Using batchJobId as the BullMQ jobId makes
  // enqueue idempotent: a duplicate enqueue (e.g. retry path) is a no-op.
  async enqueue(payload: FinishDayJobPayload): Promise<void> {
    await this.queue.add(FINISH_DAY_QUEUE, payload, {
      jobId: payload.batchJobId,
    });
    this.logger.log(
      `Enqueued finish-day batchJobId=${payload.batchJobId} seller=${payload.sellerId} date=${payload.deliveryDate}`,
    );
  }

  async onModuleDestroy() {
    await this.queue?.close().catch(() => undefined);
  }
}
