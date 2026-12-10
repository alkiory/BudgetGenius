import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduledPaymentController } from '@adapters/payments/http/scheduled-payment.controller';
import { ScheduledPaymentRepository } from '@adapters/payments/persistence/scheduled-payment.repository';
import { ScheduledPaymentAutomationService } from '@application/payments/scheduled-payment-automation.service';
import { ScheduledPaymentService } from '@application/payments/scheduled-payment.service';
import { Card } from '@domain/card/card.entity';
import { ScheduledPaymentRun } from '@domain/payment/scheduled-payment-run.entity';
import { ScheduledPayment } from '@domain/payment/scheduled-payment.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([ScheduledPayment, Card, ScheduledPaymentRun]),
  ],
  controllers: [ScheduledPaymentController],
  providers: [
    ScheduledPaymentService,
    ScheduledPaymentAutomationService,
    ScheduledPaymentRepository,
  ],
  exports: [ScheduledPaymentService, ScheduledPaymentAutomationService],
})
export class ScheduledPaymentsModule {}
