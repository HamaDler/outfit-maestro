import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { envSchema } from './config/env';
import { HealthModule } from './health/health.module';
import { ItemsModule } from './items/items.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    // Loads apps/api/.env, validates it against envSchema, and fails the boot on
    // error. isGlobal makes ConfigService injectable everywhere.
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    PrismaModule,
    HealthModule,
    ItemsModule,
  ],
})
export class AppModule {}
