import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

// @Global: import PrismaModule once (in AppModule) and PrismaService becomes
// injectable everywhere, without re-importing it in every feature module.
// Being a single provider also means one shared connection pool.
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
