import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';

// Global like PrismaModule: items now, body photos and try-on results later.
@Global()
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
