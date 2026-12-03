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

  /** Category the generated transaction is filed under (budget matching). */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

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

/**
 * Body of the "mark paid" call: the occurrence the client is looking at.
 *
 * Required on purpose. It is what tells the server which day the tap meant, so
 * a double tap or a stale tab is refused instead of paying the following
 * month. A body-less call is a 400, never a silent next occurrence.
 */
export class PayScheduledPaymentDto {
  @IsNotEmpty()
  @IsISO8601({ strict: true })
  occurrenceDate: string;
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
  @IsString()
  @MaxLength(80)
  category?: string;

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
