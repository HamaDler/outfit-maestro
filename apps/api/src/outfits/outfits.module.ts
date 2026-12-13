import { Module } from '@nestjs/common';
import { ItemsModule } from '../items/items.module';
import { OutfitsController } from './outfits.controller';
import { OutfitsService } from './outfits.service';

@Module({
  // ItemsModule exports ItemsService, used to turn item rows into responses.
  imports: [ItemsModule],
  controllers: [OutfitsController],
  providers: [OutfitsService],
  exports: [OutfitsService],
})
export class OutfitsModule {}
