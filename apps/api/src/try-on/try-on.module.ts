import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { OutfitsModule } from '../outfits/outfits.module';
import { TRY_ON_QUEUE } from '../queue/queue.module';
import { BodyPhotosService } from './body-photos.service';
import { TryOnController } from './try-on.controller';
import { TryOnProcessor } from './try-on.processor';
import { TryOnService } from './try-on.service';

@Module({
  imports: [BullModule.registerQueue({ name: TRY_ON_QUEUE }), OutfitsModule],
  controllers: [TryOnController],
  providers: [BodyPhotosService, TryOnService, TryOnProcessor],
})
export class TryOnModule {}
