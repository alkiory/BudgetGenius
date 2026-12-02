import { IsBoolean, IsOptional } from 'class-validator';

/**
 * Both fields are optional on purpose: the client can flip one switch without
 * having to send the state of the other, and a body with neither reads the
 * current answer instead of resetting anything.
 */
export class UpdateSharingDto {
  /** Expenses and income, as seen in the transaction list. */
  @IsOptional()
  @IsBoolean()
  transactions?: boolean;

  /** Budgets, savings plus the ordinary ones. */
  @IsOptional()
  @IsBoolean()
  budgets?: boolean;
}
