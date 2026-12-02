import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduledPaymentController } from '@adapters/payments/http/scheduled-payment.controller';
import { ScheduledPaymentRepository } from '@adapters/payments/persistence/scheduled-payment.repository';
import { ScheduledPaymentService } from '@application/payments/scheduled-payment.service';
import { Card } from '@domain/card/card.entity';
import { ScheduledPayment } from '@domain/payment/scheduled-payment.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ScheduledPayment, Card])],
  controllers: [ScheduledPaymentController],
  providers: [ScheduledPaymentService, ScheduledPaymentRepository],
  exports: [ScheduledPaymentService],
})
export class ScheduledPaymentsModule {}
