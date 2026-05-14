// Queue constants — single source of truth for queue names + tunables.
// WHY: Phase 2 of the high-scale plan calls for a dedicated `delivery-finish-day`
//      queue with worker concurrency 2 (RAM/CPU envelope: 4GB/2vCPU).
// HOW: Import these wherever a queue name or chunk size is needed; never inline.

export const FINISH_DAY_QUEUE = 'delivery-finish-day';

// Chunk size for per-transaction work inside the worker.
// 500 rows keeps a single PG transaction well under the 5s Prisma interactive
// budget on Supabase, even with the per-chunk audit + ledger inserts.
export const FINISH_DAY_CHUNK_SIZE = 500;

// Worker concurrency — see plan's "REQUIRED INFRASTRUCTURE RULES > Worker Concurrency".
export const FINISH_DAY_WORKER_CONCURRENCY = 2;

// BullMQ retry policy. After this many attempts the job is marked FAILED
// and surfaced via the BatchJob row's lastError + status.
export const FINISH_DAY_JOB_ATTEMPTS = 5;
export const FINISH_DAY_JOB_BACKOFF_MS = 5_000;
