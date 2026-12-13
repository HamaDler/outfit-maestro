import { Global, Module } from '@nestjs/common';
import { BackgroundRemovalService } from './background-removal.service';

// Global so the model loads once and is shared (it takes ~1 GB of memory).
@Global()
@Module({
  providers: [BackgroundRemovalService],
  exports: [BackgroundRemovalService],
})
export class ImagesModule {}
