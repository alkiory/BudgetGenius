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
}
