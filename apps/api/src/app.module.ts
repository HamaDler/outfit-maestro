import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { envSchema } from './config/env';
import { HealthModule } from './health/health.module';
import { ItemsModule } from './items/items.module';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';

@Module({
  imports: [
    // Loads apps/api/.env, validates it against envSchema, and fails the boot on
    // error. isGlobal makes ConfigService injectable everywhere.
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    PrismaModule,
    StorageModule,
    // Registers the global AuthGuard: every route needs a session unless @Public().
    AuthModule,
    HealthModule,
    ItemsModule,
  ],
})
export class AppModule {}
