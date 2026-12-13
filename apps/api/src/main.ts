import { StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import { AppModule } from './app.module';
import type { Auth } from './auth/auth';
import { AUTH } from './auth/auth.constants';
import type { Env } from './config/env';

async function bootstrap() {
  // bodyParser: false because Better Auth must read the raw request body
  // itself. If Express parsed the JSON first, the body stream would already
  // be consumed and Better Auth's sign-in would hang.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });

  // Better Auth handles every /api/auth/* request (sign-up, sign-in, sign-out,
  // get-session) on its own. It's registered directly on Express, before Nest's
  // routes, guards and pipes, which never see these requests.
  const auth = app.get<Auth>(AUTH);
  app.getHttpAdapter().getInstance().all('/api/auth/{*path}', toNodeHandler(auth));

  // Now turn JSON parsing back on, for every route registered after this
  // point: all of Nest's controllers.
  app.useBodyParser('json');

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
