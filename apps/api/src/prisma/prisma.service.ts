import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import type { Env } from '../config/env';

/**
 * The Prisma client as a Nest provider. Extending PrismaClient means you can
 * inject PrismaService and call `this.prisma.user.findMany()` directly.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    // Prisma 7 talks to Postgres through a driver adapter (here: node-postgres)
    // instead of a bundled Rust engine. The URL comes from validated config.
    super({
      adapter: new PrismaPg({ connectionString: config.get('DATABASE_URL', { infer: true }) }),
    });
  }

  // Runs once while Nest builds the module graph, before the app starts listening.
  // Note: with a driver adapter, $connect() just prepares the client; the pg pool
  // opens real connections on the first query. So the API still boots when the DB
  // is down, and /api/health/ready is what tells you whether it is reachable.
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  // Runs on app.close() or, with enableShutdownHooks() in main.ts, on SIGINT/SIGTERM.
  // Closes the connection pool so the process can exit cleanly.
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
