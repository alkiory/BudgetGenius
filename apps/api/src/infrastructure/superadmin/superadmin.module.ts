import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppApiKey } from '@domain/superadmin/app-api-key.entity';
import { AppModule as AppModuleEntity } from '@domain/superadmin/app-module.entity';
import { AppNotification } from '@domain/superadmin/app-notification.entity';
import { AppProviderKey } from '@domain/superadmin/app-provider-key.entity';
import { EmailCampaign } from '@domain/superadmin/email-campaign.entity';
import { EmailCampaignDelivery } from '@domain/superadmin/email-campaign-delivery.entity';
import { Budget } from '@domain/dashboard/budget.entity';
import { ExpenseCategory } from '@domain/dashboard/expense-category.entity';
import { Transaction } from '@domain/dashboard/transaction.entity';
import { User } from '@domain/user/user.entity';
import { UserSettings } from '@domain/user/user-settings.entity';
import { AppApiKeyService } from '@application/superadmin/app-api-key.service';
import { AppModuleService } from '@application/superadmin/app-module.service';
import { AppNotificationService } from '@application/superadmin/app-notification.service';
import { AppProviderKeyService } from '@application/superadmin/app-provider-key.service';
import { EmailCampaignService } from '@application/superadmin/email-campaign.service';
import { SuperAdminOverviewService } from '@application/superadmin/superadmin-overview.service';
import { SuperAdminController } from '@adapters/superadmin/http/superadmin.controller';
import { AppModuleController } from '@adapters/superadmin/http/app-module.controller';
import { MediaController } from '@adapters/superadmin/http/media.controller';
import { AppApiKeyController } from '@adapters/superadmin/http/app-api-key.controller';
import { AppNotificationController } from '@adapters/superadmin/http/app-notification.controller';
import { AppProviderKeyController } from '@adapters/superadmin/http/app-provider-key.controller';
import { EmailCampaignController } from '@adapters/superadmin/http/email-campaign.controller';
import { EmailCampaignRecipientsRepository } from '@adapters/superadmin/persistence/email-campaign-recipients.repository';
import { EmailCampaignDeliveriesRepository } from '@adapters/superadmin/persistence/email-campaign-deliveries.repository';
import { EmailHealthRepository } from '@adapters/superadmin/persistence/email-health.repository';
import { EmailHealthController } from '@adapters/superadmin/http/email-health.controller';
import { EmailHealthService } from '@application/superadmin/email-health.service';
import { MailModule } from '@infrastructure/mail/mail.module';
import { LoggingService } from '@infrastructure/log/logger.service';
import { AiModule } from '@infrastructure/ai/module/ai.module';
import { MediaModule } from '@infrastructure/media/media.module';

/**
 * Superadmin backoffice: modules, API keys, announcements, campaigns, usage
 * metrics and email health. Scope is the product, never individual accounts —
 * the one exception is `EmailHealthController`, which lists the addresses the
 * Resend webhook flagged so a broken sender can be spotted without the logs.
 */
@Module({
  imports: [
    AiModule,
    MediaModule,
    MailModule,
    TypeOrmModule.forFeature([
      AppModuleEntity,
      AppApiKey,
      AppNotification,
      AppProviderKey,
      EmailCampaign,
      EmailCampaignDelivery,
      User,
      UserSettings,
      Transaction,
      Budget,
      ExpenseCategory,
    ]),
  ],
  controllers: [
    SuperAdminController,
    AppModuleController,
    MediaController,
    AppApiKeyController,
    AppNotificationController,
    AppProviderKeyController,
    EmailCampaignController,
    EmailHealthController,
  ],
  providers: [
    AppModuleService,
    AppApiKeyService,
    AppNotificationService,
    AppProviderKeyService,
    EmailCampaignService,
    EmailCampaignRecipientsRepository,
    EmailCampaignDeliveriesRepository,
    SuperAdminOverviewService,
    EmailHealthRepository,
    EmailHealthService,
    LoggingService,
  ],
})
export class SuperAdminModule {}
