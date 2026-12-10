import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { CARD_COLORS } from '@domain/card/card-colors';

const MONEY = { allowInfinity: false, allowNaN: false };

export class CreateCardDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @IsIn(['debit', 'credit'], { message: 'type must be one of debit|credit' })
  type: 'debit' | 'credit';

  /** Last four digits only: `1234`. Nothing longer is accepted. */
  @IsOptional()
  @Matches(/^\d{4}$/, { message: 'last4 must be exactly 4 digits' })
  last4?: string | null;

  @IsOptional()
  @IsNumber(MONEY)
  balance?: number;

  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  creditLimit?: number | null;

  /** Explicit display color; null keeps the type default. */
  @IsOptional()
  @IsIn([...CARD_COLORS], {
    message:
      'color must be one of cyan|purple|blue|green|orange|pink|red|yellow|lime|emerald|violet|indigo|sky|rose|fuchsia|amber|teal|slate|gray|zinc|stone|sunset|ocean|aurora|fire|berry|midnight|tropical|lavender',
  })
  color?: string | null;
}

export class UpdateCardDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsIn(['debit', 'credit'], { message: 'type must be one of debit|credit' })
  type?: 'debit' | 'credit';

  @IsOptional()
  @Matches(/^\d{4}$/, { message: 'last4 must be exactly 4 digits' })
  last4?: string | null;

  @IsOptional()
  @IsNumber(MONEY)
  balance?: number;

  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  creditLimit?: number | null;

  /** Explicit display color; null keeps the type default. */
  @IsOptional()
  @IsIn([...CARD_COLORS], {
    message: 'color must be one of cyan|purple|blue|green|orange|pink',
  })
  color?: string | null;
}
