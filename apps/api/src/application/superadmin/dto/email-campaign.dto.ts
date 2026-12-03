import {
  IsDateString,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';

export class CreateEmailCampaignDto {
  @IsString()
  @Length(3, 140)
  subject: string;

  /** Plain text; the mailer escapes it and renders the HTML wrapper. */
  @IsString()
  @MinLength(3)
  @MaxLength(20000)
  body: string;

  /**
   * Optional schedule. Without it the campaign stays a draft until an
   * operator sends it by hand.
   */
  /** Optional English copy; recipients with an English locale get it. */
  @IsOptional()
  @IsString()
  @Length(3, 140)
  subjectEn?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(20000)
  bodyEn?: string;

  @IsOptional()
  @IsDateString()
  scheduledAt?: string;
}

export class UpdateEmailCampaignDto extends PartialType(
  CreateEmailCampaignDto,
) {}
