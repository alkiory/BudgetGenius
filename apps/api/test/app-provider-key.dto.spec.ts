/**
 * The provider endpoint stored on each Finny key is what the SDK is pointed
 * at, so it has to be an actual http(s) URL: a bare host would make the
 * client fail with a confusing transport error instead of a validation one.
 */

import {
  CreateAppProviderKeyDto,
  UpdateAppProviderKeyDto,
} from '@application/superadmin/dto/app-provider-key.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

const payload = (extra: Record<string, unknown>) => ({
  label: 'OpenRouter',
  key: 'sk-or-v1-12345678',
  ...extra,
});

type ProviderKeyDto =
  | typeof CreateAppProviderKeyDto
  | typeof UpdateAppProviderKeyDto;

const baseUrlErrors = async (
  extra: Record<string, unknown>,
  dto: ProviderKeyDto = CreateAppProviderKeyDto,
) => {
  const instance = plainToInstance(dto, payload(extra));
  const errors = await validate(instance as object);
  return errors.filter((error) => error.property === 'baseUrl');
};

describe('provider key base URL', () => {
  it('accepts https and http endpoints', async () => {
    expect(
      await baseUrlErrors({ baseUrl: 'https://openrouter.ai/api/v1' }),
    ).toHaveLength(0);
    expect(
      await baseUrlErrors({ baseUrl: 'http://localhost:11434/v1' }),
    ).toHaveLength(0);
  });

  it('rejects a base URL without a scheme or with another protocol', async () => {
    expect(
      await baseUrlErrors({ baseUrl: 'openrouter.ai/api/v1' }),
    ).toHaveLength(1);
    expect(
      await baseUrlErrors({ baseUrl: 'ftp://openrouter.ai/v1' }),
    ).toHaveLength(1);
  });

  it('allows an empty value so the default endpoint applies', async () => {
    expect(await baseUrlErrors({ baseUrl: '' })).toHaveLength(0);
  });

  it('applies the same rule when updating an existing key', async () => {
    expect(
      await baseUrlErrors(
        { baseUrl: 'openrouter.ai/api/v1' },
        UpdateAppProviderKeyDto,
      ),
    ).toHaveLength(1);
    expect(
      await baseUrlErrors(
        { baseUrl: 'https://openrouter.ai/api/v1' },
        UpdateAppProviderKeyDto,
      ),
    ).toHaveLength(0);
  });
});
