import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

/**
 * Connects BullMQ to Redis once for the whole app. Feature modules then
 * register the queues they use (BullModule.registerQueue) and their workers.
 *
 * Why a queue at all: background removal takes seconds and AI calls can fail
 * or be slow. Instead of making the phone wait (and lose the work if the
 * request dies), the request only records "this needs doing" in Redis and
 * returns. A worker picks the job up, retries it on failure, and the app polls
 * the item's status.
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const url = new URL(config.get('REDIS_URL', { infer: true }));
        return {
          connection: {
            host: url.hostname,
            port: Number(url.port || 6379),
            username: url.username || undefined,
            password: url.password ? decodeURIComponent(url.password) : undefined,
            db: Number(url.pathname.slice(1) || 0),
            tls: url.protocol === 'rediss:' ? {} : undefined,
          },
        };
      },
    }),
  ],
})
export class QueueModule {}

export const TAG_ITEM_QUEUE = 'tag-item';
export const TRY_ON_QUEUE = 'try-on';

export interface TagItemJob {
  itemId: string;
}
export interface TryOnJob {
  tryOnId: string;
}
