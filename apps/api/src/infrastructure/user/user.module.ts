import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@domain/user/user.entity';
import { UserController } from '@adapters/user/http/user.controller';
import { UserService } from '@application/user/user.service';
import { LoggingService } from '@infrastructure/log/logger.service';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { UserSettingsModule } from './user-settings.module';
import { MediaModule } from '@infrastructure/media/media.module';
import { RedisService } from '@infrastructure/config/redis.service';
import { TokenEpochService } from '@application/auth/token-epoch.service';
import { MailModule } from '@infrastructure/mail/mail.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    UserSettingsModule,
    MediaModule,
    // Same singleton the auth flows use: the first-password notice goes out
    // through the process-wide mailer and its counters.
    MailModule,
  ],
  controllers: [UserController],
  providers: [
    UserService,
    UserRepositoryImpl,
    LoggingService,
    // Used to revoke the stored refresh token on a password change.
    RedisService,
    // Bumped by that same change so access tokens die with it.
    TokenEpochService,
  ],
  exports: [UserService, UserRepositoryImpl],
})
export class UserModule {}
