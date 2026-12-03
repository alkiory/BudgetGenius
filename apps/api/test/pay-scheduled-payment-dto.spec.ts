/**
 * The pay endpoint must never fall back to "pay whatever is pending next":
 * `occurrenceDate` is what pins the request to the day the client saw, and it
 * is the guard that turns a double tap into a 409. These tests exercise the
 * DTO the way the global `ValidationPipe` does (plainToInstance + validate),
 * so a body without the field is a 400 before the service is reached.
 */
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PayScheduledPaymentDto } from '@application/payments/dto/scheduled-payment.dto';

const errorsFor = async (body: Record<string, unknown>) => {
  const dto = plainToInstance(PayScheduledPaymentDto, body);
  const errors = await validate(dto, {
    whitelist: true,
    forbidUnknownValues: false,
  });
  return errors.map((error) => error.property);
};

describe('PayScheduledPaymentDto', () => {
  it('accepts a plain ISO day', async () => {
    await expect(errorsFor({ occurrenceDate: '2026-12-03' })).resolves.toEqual(
      [],
    );
  });

  it('rejects an empty body', async () => {
    await expect(errorsFor({})).resolves.toContain('occurrenceDate');
  });

  it('rejects a missing or blank occurrence date', async () => {
    await expect(errorsFor({ occurrenceDate: undefined })).resolves.toContain(
      'occurrenceDate',
    );
    await expect(errorsFor({ occurrenceDate: '   ' })).resolves.toContain(
      'occurrenceDate',
    );
  });

  it('rejects a malformed date', async () => {
    await expect(
      errorsFor({ occurrenceDate: '03/12/2026' }),
    ).resolves.toContain('occurrenceDate');
  });
});
