// RedisConnectionService — single shared ioredis connection factory for BullMQ.
// WHY: BullMQ recommends ONE Redis connection per Queue and per Worker. Sharing
//      a connection across both classes breaks blocking commands. We expose a
//      factory that returns a fresh connection on demand, but a single instance
//      lives at the module level for the producer side.
// HOW: env REDIS_URL (full URL) wins; otherwise REDIS_HOST/PORT/PASSWORD/DB.
//      Falls back to localhost:6379 in dev — same defaults as ioredis.

import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import IORedis, { Redis, RedisOptions } from 'ioredis';

@Injectable()
export class RedisConnectionService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisConnectionService.name);
  // We keep a single "shared" connection for producers (Queue + QueueEvents).
  // Workers create their own connection via `create()` because BullMQ blocks
  // on BRPOPLPUSH inside the worker connection and that must not be shared.
  private shared?: Redis;

  getSharedConnection(): Redis {
    if (!this.shared) {
      this.shared = this.create();
    }
    return this.shared;
  }

  // Create a new connection. BullMQ requires `maxRetriesPerRequest: null` and
  // `enableReadyCheck: false` for the connection it uses for blocking ops.
  create(): Redis {
    const url = process.env.REDIS_URL;
    const opts: RedisOptions = {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: false,
    };

    const client = url
      ? new IORedis(url, opts)
      : new IORedis({
          host: process.env.REDIS_HOST ?? '127.0.0.1',
          port: Number(process.env.REDIS_PORT ?? 6379),
          password: process.env.REDIS_PASSWORD,
          db: Number(process.env.REDIS_DB ?? 0),
          ...opts,
        });

    // Connection-level error logging only — per-job errors are reported on the Worker.
    client.on('error', (err) => {
      this.logger.error(`Redis error: ${err.message}`);
    });
    return client;
  }

  async onModuleDestroy() {
    // Worker connections are cleaned up by their owning Worker.close().
    // We only own the shared producer connection here.
    if (this.shared) {
      await this.shared.quit().catch(() => undefined);
      this.shared = undefined;
    }
  }
}
