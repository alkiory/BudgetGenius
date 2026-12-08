import { Module } from '@nestjs/common';
import { SyncService } from '@application/sync/sync.service';
import { SyncController } from '@adapters/sync/http/sync.controller';
import { RedisService } from '@infrastructure/config/redis.service';
import { GroupModule } from '@infrastructure/group/group.module';

@Module({
  imports: [GroupModule],
  controllers: [SyncController],
  providers: [SyncService, RedisService],
})
export class SyncModule {}
