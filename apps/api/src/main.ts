import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import type { Env } from './config/env';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Every route lives under /api, e.g. /api/health/live.
  app.setGlobalPrefix('api');

  // Validates every @Body/@Query/@Param that declares a `schema` (zod, via the
  // Standard Schema spec). Invalid input gets a 400 before any controller runs.
  app.useGlobalPipes(new StandardSchemaValidationPipe());

  // Makes Ctrl+C / SIGTERM run onModuleDestroy hooks (e.g. Prisma disconnect).
  app.enableShutdownHooks();

  // No CORS: CORS is a browser rule, and native apps don't send preflight
  // requests or enforce it.

  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const port = config.get('PORT', { infer: true });

  // 0.0.0.0 listens on every network interface, so your phone can reach the
  // API at your LAN IP. "localhost" would accept connections from this machine only.
  await app.listen(port, '0.0.0.0');
  console.log(`API listening on http://0.0.0.0:${port}/api`);
}
void bootstrap();
