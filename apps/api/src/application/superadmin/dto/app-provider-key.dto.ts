import { PartialType } from '@nestjs/mapped-types';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
  registerDecorator,
  ValidateIf,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';
import {
  ProviderBaseUrlProblem,
  providerBaseUrlProblem,
} from '@domain/superadmin/provider-endpoint';

const BASE_URL_MESSAGE: Record<ProviderBaseUrlProblem, string> = {
  scheme: 'baseUrl must be an http(s) URL',
  query: 'baseUrl must not contain a query string or fragment',
  insecure:
    'baseUrl must use https unless it points to a local or private host',
};

/** Rejects the URLs the SDK would call at the wrong path or in clear text. */
function IsProviderBaseUrl(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isProviderBaseUrl',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && providerBaseUrlProblem(value) === null,
        defaultMessage: (args: ValidationArguments) =>
          BASE_URL_MESSAGE[
            typeof args.value === 'string'
              ? providerBaseUrlProblem(args.value) ?? 'scheme'
              : 'scheme'
          ],
      },
    });
}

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
   * inherits the deployment endpoint, so it is only validated when present. */
  @IsOptional()
  @ValidateIf((_, value) => value !== '')
  @IsProviderBaseUrl()
  @MaxLength(300)
  baseUrl?: string;

  /** Model as the provider names it, e.g. `openai/gpt-4o-mini`. Required
   * whenever the row carries its own `baseUrl`; empty only falls back to the
   * deployment default (OpenAI's `gpt-4o-mini`) for inherited endpoints. */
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
