import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { envSchema } from './config/env';
import { HealthModule } from './health/health.module';
import { ImagesModule } from './images/images.module';
import { ItemsModule } from './items/items.module';
import { OutfitsModule } from './outfits/outfits.module';
import { PrismaModule } from './prisma/prisma.module';
import { QueueModule } from './queue/queue.module';
import { StorageModule } from './storage/storage.module';
import { StyleProfileModule } from './style-profile/style-profile.module';
import { TryOnModule } from './try-on/try-on.module';
import { UsersModule } from './users/users.module';
import { WeatherModule } from './weather/weather.module';

@Module({
  imports: [
    // Loads apps/api/.env, validates it against envSchema, and fails the boot on
    // error. isGlobal makes ConfigService injectable everywhere.
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    PrismaModule,
    StorageModule,
    QueueModule,
    AiModule,
    ImagesModule,
    WeatherModule,
    // Registers the global AuthGuard: every route needs a session unless @Public().
    AuthModule,
    HealthModule,
    ItemsModule,
    UsersModule,
    StyleProfileModule,
    OutfitsModule,
    TryOnModule,
  ],
})
export class AppModule {}
