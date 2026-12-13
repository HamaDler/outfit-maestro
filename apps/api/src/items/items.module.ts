import { Module } from '@nestjs/common';
import { ItemsController } from './items.controller';
import { ItemsService } from './items.service';

// A feature module: everything about clothing items in one place.
@Module({
  controllers: [ItemsController],
  providers: [ItemsService],
})
export class ItemsModule {}
