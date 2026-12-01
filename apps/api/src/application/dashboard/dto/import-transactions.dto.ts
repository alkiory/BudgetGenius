import { Type } from 'class-transformer';
import { ImportExpenseCategoryItemDto } from './import-expense-categories.dto';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class ImportTransactionItemDto {
  @IsDateString()
  date: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsString()
  @IsNotEmpty()
  category: string;

  @IsNumber()
  amount: number;

  @IsOptional()
  @IsString()
  recurrence?: string | null;
}

export class ImportTransactionsDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => ImportTransactionItemDto)
  transactions: ImportTransactionItemDto[];

  /**
   * Categories the workbook brings, written in the same transaction as the
   * rows. They travel here so both parts are validated before anything is
   * written: a category list that breaks its own validation would otherwise
   * leave the transactions committed without the categories they name.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => ImportExpenseCategoryItemDto)
  categories?: ImportExpenseCategoryItemDto[];
}
