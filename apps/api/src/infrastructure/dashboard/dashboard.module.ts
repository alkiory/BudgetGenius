import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggingService } from '@infrastructure/log/logger.service';
import { TransactionController } from '@adapters/dashboard/http/transaction.controller';
import { TransactionService } from '@application/dashboard/services/transaction.service';
import { TransactionExportService } from '@application/dashboard/services/transaction-export.service';
import { BudgetService } from '@application/dashboard/services/budget.service';
import { TransactionRepository } from '@adapters/dashboard/persistence/transaction.repository';
import { ExpenseCategoryService } from '@application/dashboard/services/expense-category.service';
import { ExpenseCategory } from '@domain/dashboard/expense-category.entity';
import { Budget } from '@domain/dashboard/budget.entity';
import { BudgetRepository } from '@adapters/dashboard/persistence/budget.repository';
import { Overview } from '@domain/dashboard/overview.entity';
import { Transaction } from '@domain/dashboard/transaction.entity';
import { ExpenseCategoryRepository } from '@adapters/dashboard/persistence/expense-category.repository';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { User } from '@domain/user/user.entity';
import { BudgetController } from '@adapters/dashboard/http/budget.controller';
import { OverviewController } from '@adapters/dashboard/http/overview.controller';
import { OverviewService } from '@application/dashboard/services/overview.service';
import { BudgetCategory } from '@domain/dashboard/budget-category.entity';
import { ReportsController } from '@adapters/dashboard/http/reports.controller';
import { ReportService } from '@application/dashboard/services/reports.service';
import { ReportExportService } from '@application/dashboard/services/report-export.service';
import { ReportRepository } from '@adapters/dashboard/persistence/reports.repository';
import { OverviewRepository } from '@adapters/dashboard/persistence/overview.repository';
import { ExpenseCategoryController } from '@adapters/dashboard/http/expense-category.controller';
import { UserSettingsModule } from '@infrastructure/user/user-settings.module';
import { GroupModule } from '@infrastructure/group/group.module';
import { MailModule } from '@infrastructure/mail/mail.module';
import { ExportDeliveryService } from '@application/dashboard/services/export-delivery.service';
import { ExportDownloadController } from '@adapters/dashboard/http/export-download.controller';
import { AccountExportController } from '@adapters/dashboard/http/account-export.controller';
import { AccountExportService } from '@application/dashboard/services/account-export.service';

@Module({
  imports: [
    // Budget categories and report exports stamp/format money with the
    // user's saved profile currency (EUR fallback) — see
    // `UserSettingsService.getCurrencyForUser`.
    UserSettingsModule,
    // Una sola instancia del mailer en todo el proceso: sus contadores son
    // del proceso, no de cada módulo que envía correo.
    MailModule,
    // The dashboard and the lists ask the family model who they may read.
    GroupModule,
    // Los avisos de exportación firman su enlace de descarga con el mismo
    // secreto JWT que el resto de la API (propósito propio: export-download).
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: '7d' },
      }),
    }),
    TypeOrmModule.forFeature([
      ExpenseCategory,
      Budget,
      BudgetCategory,
      Transaction,
      Overview,
      User,
    ]),
  ],
  controllers: [
    TransactionController,
    BudgetController,
    OverviewController,
    ReportsController,
    ExpenseCategoryController,
    ExportDownloadController,
    AccountExportController,
  ],
  providers: [
    LoggingService,
    TransactionService,
    TransactionExportService,
    BudgetService,
    TransactionRepository,
    ExpenseCategoryService,
    BudgetRepository,
    ExpenseCategoryRepository,
    UserRepositoryImpl,
    OverviewService,
    ReportService,
    ReportExportService,
    ReportRepository,
    OverviewRepository,
    ExportDeliveryService,
    AccountExportService,
  ],
  exports: [TransactionService, BudgetService],
})
export class DashboardModule {}
