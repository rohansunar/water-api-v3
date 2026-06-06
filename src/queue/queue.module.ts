// QueueModule — central wiring for BullMQ producers (and Phase 2 worker).
// WHY: Keeps Redis + queue setup in one place so feature modules only depend
//      on the producer service, not the BullMQ library directly.
// HOW: Marked @Global so any module (delivery, future product-sale bulk, etc.)
//      can inject the queue producer without re-importing in every feature.

import { Global, Module } from '@nestjs/common';
import { FinishDayQueueService } from './services/finish-day-queue.service';
import { RedisConnectionService } from './services/redis-connection.service';

@Global()
@Module({
  providers: [
    RedisConnectionService,
    FinishDayQueueService,
  ],
  exports: [
    RedisConnectionService,
    FinishDayQueueService,
  ],
})
export class QueueModule {}
