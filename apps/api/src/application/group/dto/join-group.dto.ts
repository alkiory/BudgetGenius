import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class JoinGroupDto {
  /** Ten characters, but the service normalises case and trims spaces first. */
  @IsString()
  @Length(6, 12)
  code: string;

  /**
   * The answer to the form shown on the way in. Omitting them means private:
   * accepting an invitation never publishes anything on its own.
   */
  @IsOptional()
  @IsBoolean()
  sharesTransactions?: boolean;

  @IsOptional()
  @IsBoolean()
  sharesBudgets?: boolean;
}
