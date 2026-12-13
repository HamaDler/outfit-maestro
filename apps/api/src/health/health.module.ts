import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { TAG_ITEM_QUEUE } from '../queue/queue.module';
import { HealthController } from './health.controller';

@Module({
  imports: [TerminusModule, BullModule.registerQueue({ name: TAG_ITEM_QUEUE })],
  controllers: [HealthController],
})
export class HealthModule {}
