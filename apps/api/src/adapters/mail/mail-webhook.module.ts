import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@domain/user/user.entity';
import { EmailCampaignDelivery } from '@domain/superadmin/email-campaign-delivery.entity';
import { EmailCampaignDeliveriesRepository } from '@adapters/superadmin/persistence/email-campaign-deliveries.repository';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { LoggingService } from '@infrastructure/log/logger.service';
import { ResendWebhookService } from '@application/mail/resend-webhook.service';
import { ResendWebhookController } from './http/resend-webhook.controller';

/**
 * Inbound mail events. Kept out of `MailModule` because that one is the
 * outbound transport shared by auth, dashboard and superadmin; this module
 * only owns the public route Resend calls.
 *
 * The user repository is registered here (not imported from `UserModule`) so
 * the webhook does not pull the whole user surface — settings, avatars,
 * seeding — into a route that only needs one column update.
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([User, EmailCampaignDelivery]),
  ],
  controllers: [ResendWebhookController],
  providers: [
    ResendWebhookService,
    UserRepositoryImpl,
    EmailCampaignDeliveriesRepository,
    LoggingService,
  ],
})
export class MailWebhookModule {}
