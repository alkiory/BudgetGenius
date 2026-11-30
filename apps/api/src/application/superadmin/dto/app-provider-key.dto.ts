import { PartialType } from '@nestjs/mapped-types';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateAppProviderKeyDto {
  @IsString()
  @Length(2, 80)
  label: string;

  @IsString()
  @MinLength(8)
  @MaxLength(512)
  key: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  provider?: string;

  /** OpenAI-compatible root, e.g. `https://openrouter.ai/api/v1`. Empty
   * falls back to OpenAI's endpoint, so it is only validated when present. */
  @IsOptional()
  @ValidateIf((_, value) => value !== '')
  @IsUrl(
    {
      protocols: ['http', 'https'],
      require_protocol: true,
      require_tld: false,
    },
    { message: 'baseUrl must be an http(s) URL' },
  )
  @MaxLength(300)
  baseUrl?: string;

  /** Model as the provider names it, e.g. `openai/gpt-4o-mini`. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  priority?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAppProviderKeyDto extends PartialType(
  CreateAppProviderKeyDto,
) {}
