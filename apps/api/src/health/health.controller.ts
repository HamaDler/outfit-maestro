import { InjectQueue } from '@nestjs/bullmq';
import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService, HealthIndicatorService, PrismaHealthIndicator } from '@nestjs/terminus';
import type { HealthCheckResponse } from '@wardrobe/shared';
import { Public } from '../auth/decorators';
import type { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { TAG_ITEM_QUEUE } from '../queue/queue.module';

/**
 * Liveness vs readiness:
 * - Liveness (/live) answers "is the process running and able to respond?".
 *   It checks no dependencies. If it fails, the process is stuck and should be
 *   restarted.
 * - Readiness (/ready) answers "can this instance serve real requests right now?".
 *   It checks dependencies (the database, and Redis for background jobs). If it fails, traffic should be routed
 *   elsewhere until it recovers, but restarting won't help: the DB is the problem.
 * Keeping them separate stops a DB outage from causing restart loops.
 *
 * Terminus responds 200 when every check is up and 503 (same body shape) when one is down.
 */
// Public: monitoring tools (and the app's status screen) call these without signing in.
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prismaHealth: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly indicator: HealthIndicatorService,
    // Any queue works: they all share one Redis connection config.
    @InjectQueue(TAG_ITEM_QUEUE) private readonly queue: Queue,
  ) {}

  @Get('live')
  @HealthCheck()
  live(): Promise<HealthCheckResponse> {
    return this.health.check([]);
  }

  @Get('ready')
  @HealthCheck()
  ready(): Promise<HealthCheckResponse> {
    // pingCheck runs a trivial `SELECT 1` through PrismaService.
    return this.health.check([
      () => this.prismaHealth.pingCheck('database', this.prisma, { timeout: 1500 }),
      () => this.redisCheck(),
    ]);
  }

  private async redisCheck() {
    const redis = this.indicator.check('redis');
    try {
      // A real round trip to Redis. BullMQ waits forever for a lost Redis,
      // so it races a timeout.
      await Promise.race([
        this.queue.getJobCounts('wait'),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500)),
      ]);
      return redis.up();
    } catch (error) {
      return redis.down(error instanceof Error ? error.message : 'unreachable');
    }
  }
}
