/**
 * The provider endpoint stored on each Finny key is what the SDK is pointed
 * at, so it has to be a URL the SDK can append its path to, and one that does
 * not put the key on the wire in clear text.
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
  it('accepts https and plain http on a local network', async () => {
    for (const baseUrl of [
      'https://openrouter.ai/api/v1',
      'http://localhost:11434/v1',
      'http://192.168.1.9:8080/v1',
      'http://vllm:8000/v1',
      'http://[fd00::10]:8080/v1',
    ]) {
      expect(await baseUrlErrors({ baseUrl })).toHaveLength(0);
    }
  });

  it('rejects a base URL without a scheme or with another protocol', async () => {
    expect(
      await baseUrlErrors({ baseUrl: 'openrouter.ai/api/v1' }),
    ).toHaveLength(1);
    expect(
      await baseUrlErrors({ baseUrl: 'ftp://openrouter.ai/v1' }),
    ).toHaveLength(1);
  });

  it('rejects a query or fragment the SDK would append the path to', async () => {
    for (const baseUrl of [
      'https://gateway.example/v1?api-version=2024-10-21',
      'https://gateway.example/v1#chat',
      'https://gateway.example/v1?',
      'https://gateway.example/v1#',
    ]) {
      expect(await baseUrlErrors({ baseUrl })).toHaveLength(1);
    }
  });

  it('rejects plain http to a public host, which would leak the key', async () => {
    for (const baseUrl of [
      'http://gateway.example/v1',
      'http://[2001:4860:4860::8888]/v1',
    ]) {
      expect(await baseUrlErrors({ baseUrl })).toHaveLength(1);
    }
  });

  it('allows an empty value so the default endpoint applies', async () => {
    expect(await baseUrlErrors({ baseUrl: '' })).toHaveLength(0);
  });

  it('applies the same rules when updating an existing key', async () => {
    expect(
      await baseUrlErrors(
        { baseUrl: 'http://gateway.example/v1' },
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
