import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import {
  PAYMENT_DIRECTIONS,
  PAYMENT_FREQUENCIES,
  PaymentDirection,
  PaymentFrequency,
} from '@domain/payment/scheduled-payment.entity';

const MONEY = { allowInfinity: false, allowNaN: false };

export class CreateScheduledPaymentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @IsIn(PAYMENT_DIRECTIONS, {
    message: 'direction must be one of expense|income',
  })
  direction: PaymentDirection;

  @IsNumber(MONEY)
  @Min(0)
  amount: number;

  @IsIn(PAYMENT_FREQUENCIES, {
    message: 'frequency must be one of weekly|biweekly|monthly|yearly',
  })
  frequency: PaymentFrequency;

  /** Plain calendar day, `YYYY-MM-DD`. */
  @IsISO8601({ strict: true })
  nextDueDate: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  cardId?: number | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateScheduledPaymentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsIn(PAYMENT_DIRECTIONS, {
    message: 'direction must be one of expense|income',
  })
  direction?: PaymentDirection;

  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  amount?: number;

  @IsOptional()
  @IsIn(PAYMENT_FREQUENCIES, {
    message: 'frequency must be one of weekly|biweekly|monthly|yearly',
  })
  frequency?: PaymentFrequency;

  @IsOptional()
  @IsISO8601({ strict: true })
  nextDueDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  cardId?: number | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
