import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService, PrismaHealthIndicator } from '@nestjs/terminus';
import type { HealthCheckResponse } from '@wardrobe/shared';
import { Public } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Liveness vs readiness:
 * - Liveness (/live) answers "is the process running and able to respond?".
 *   It checks no dependencies. If it fails, the process is stuck and should be
 *   restarted.
 * - Readiness (/ready) answers "can this instance serve real requests right now?".
 *   It checks dependencies (the database). If it fails, traffic should be routed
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
    ]);
  }
}
