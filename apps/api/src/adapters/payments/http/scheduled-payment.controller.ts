import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ScheduledPaymentService } from '@application/payments/scheduled-payment.service';
import {
  CreateScheduledPaymentDto,
  PayScheduledPaymentDto,
  UpdateScheduledPaymentDto,
} from '@application/payments/dto/scheduled-payment.dto';
import { ScheduledPayment } from '@domain/payment/scheduled-payment.entity';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';

@ApiTags('scheduled-payments')
@Controller('scheduled-payments')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ScheduledPaymentController {
  constructor(private readonly svc: ScheduledPaymentService) {}

  @Get()
  @ApiOperation({
    summary: 'List the scheduled payments of the current account',
  })
  @ApiResponse({ status: 200, type: [ScheduledPayment] })
  getAll(@Req() req) {
    return this.svc.list(req.user.userId);
  }

  @Post()
  @ApiOperation({
    summary: 'Schedule a payment, bill, subscription or payroll',
  })
  @ApiResponse({ status: 201, type: ScheduledPayment })
  create(@Req() req, @Body() dto: CreateScheduledPaymentDto) {
    return this.svc.create(req.user.userId, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Edit a scheduled payment' })
  @ApiResponse({ status: 200, type: ScheduledPayment })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateScheduledPaymentDto,
    @Req() req,
  ) {
    return this.svc.update(req.user.userId, +id, dto);
  }

  @Post(':id/pay')
  @ApiOperation({ summary: 'Mark the pending occurrence as paid' })
  @ApiResponse({ status: 200, description: 'Payment rolled to its next date' })
  @ApiResponse({ status: 409, description: 'Occurrence already paid' })
  pay(
    @Param('id') id: string,
    @Body() dto: PayScheduledPaymentDto,
    @Req() req,
  ) {
    // A body-less call is still valid (older clients): `occurrenceDate` is
    // optional, so read it defensively instead of dereferencing undefined.
    return this.svc.markPaid(req.user.userId, +id, dto?.occurrenceDate);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove a scheduled payment' })
  @ApiResponse({ status: 200, description: 'Deleted' })
  remove(@Param('id') id: string, @Req() req) {
    return this.svc.remove(req.user.userId, +id);
  }
}
