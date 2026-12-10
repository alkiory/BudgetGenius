import { Type } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsNumber,
  ValidateNested,
  IsDate,
  IsIn,
  IsBoolean,
} from 'class-validator';

export class UpdateBudgetDto {
  @IsNumber()
  id: number;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  period?: string;

  @IsOptional()
  @IsIn(['spending', 'savings'], {
    message: 'type must be one of spending|savings',
  })
  type?: 'spending' | 'savings';

  @IsOptional()
  @IsDate()
  @Type(() => Date)
  startDate?: Date;

  @IsOptional()
  @IsDate()
  @Type(() => Date)
  endDate?: Date;

  @IsOptional()
  @IsNumber()
  totalAllocated?: number;

  @IsOptional()
  @IsNumber()
  totalSpent?: number;

  @IsOptional()
  @IsBoolean()
  isShared?: boolean;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => UpdateBudgetCategoryDto)
  categories?: UpdateBudgetCategoryDto[];
}

export class UpdateBudgetCategoryDto {
  @IsNumber()
  id: number;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  allocated?: number;

  /**
   * New absolute manual baseline. When present this is authoritative and
   * the API recomputes `spent` as `manualSpent + transaction spending`.
   */
  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  manualSpent?: number;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  spent?: number;

  /**
   * RF-03: account the contribution is paid from. Required when a member adds
   * money to a shared budget; the creator's own edit does not move accounts.
   */
  @IsOptional()
  @IsNumber()
  cardId?: number;
}
