import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { createAuth } from './auth';
import { AUTH } from './auth.constants';
import { AuthGuard } from './auth.guard';

@Global()
@Module({
  providers: [
    {
      // A factory provider: Nest calls useFactory with the `inject` list once,
      // at startup, and shares the result wherever AUTH is injected.
      provide: AUTH,
      inject: [PrismaService, ConfigService],
      useFactory: (prisma: PrismaService, config: ConfigService<Env, true>) =>
        createAuth(prisma, {
          secret: config.get('BETTER_AUTH_SECRET', { infer: true }),
          baseURL: config.get('BETTER_AUTH_URL', { infer: true }),
          isDevelopment: config.get('NODE_ENV', { infer: true }) === 'development',
        }),
    },
    // APP_GUARD registers AuthGuard for every route in the app, with DI.
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AUTH],
})
export class AuthModule {}
