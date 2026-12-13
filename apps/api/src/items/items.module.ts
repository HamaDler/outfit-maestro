import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TAG_ITEM_QUEUE } from '../queue/queue.module';
import { ItemsController } from './items.controller';
import { ItemsService } from './items.service';
import { TagItemProcessor } from './tag-item.processor';

// A feature module: everything about clothing items in one place, including
// the worker that processes their photos.
@Module({
  imports: [BullModule.registerQueue({ name: TAG_ITEM_QUEUE })],
  controllers: [ItemsController],
  providers: [ItemsService, TagItemProcessor],
  exports: [ItemsService],
})
export class ItemsModule {}
