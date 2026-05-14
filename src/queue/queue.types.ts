// Queue payload types — strictly typed contract between API and worker.
// WHY: Workers run in a separate process/concurrency context and must not
//      receive HTTP request objects. We serialize only the primitives needed
//      to RE-query state from the DB (per Phase 2 plan: "No customer payload.
//      The worker re-queries.").
// HOW: The producer (FinishDayQueue.enqueue) builds this object; the consumer
//      (FinishDayProcessor.process) deserializes it from BullMQ.

import { AuditActorRole } from '@prisma/client';

export interface FinishDayJobPayload {
  batchJobId: string;
  sellerId: string;
  // Pure ISO date string (YYYY-MM-DD). Stored on BatchJob.deliveryDate.
  deliveryDate: string;
  deliveryDayAndAreaId: string;
  riderId?: string;
  actorRole: AuditActorRole;
  actorId: string;
}
