import { Module } from '@nestjs/common';
import { MediaService } from '@application/superadmin/media.service';

/**
 * Image storage, shared by the backoffice (page images) and the account
 * profile (avatars). It is a module of its own so neither feature has to
 * import the other's module just to reach `MediaService`.
 */
@Module({
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
