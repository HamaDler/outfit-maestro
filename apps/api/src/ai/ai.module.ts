import { Global, Module } from '@nestjs/common';
import { AiService } from './ai.service';

// Global: items (tagging), style profile, outfits and try-on all use it.
@Global()
@Module({
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}
