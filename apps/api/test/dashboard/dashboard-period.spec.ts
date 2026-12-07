import { BadRequestException } from '@nestjs/common';
import {
  currentMonthInTimeZone,
  resolveDashboardPeriod,
} from '@application/dashboard/services/dashboard-period';

describe('dashboard period', () => {
  it('uses the calendar month in the user timezone', () => {
    // 04:30 UTC is still 23:30 on 30 November in Bogota (UTC-5).
    expect(
      currentMonthInTimeZone(
        'America/Bogota',
        new Date('2026-12-01T04:30:00.000Z'),
      ),
    ).toEqual({ start: '2026-11-01', end: '2026-11-30' });

    // Half an hour later the local calendar has moved to December.
    expect(
      currentMonthInTimeZone(
        'America/Bogota',
        new Date('2026-12-01T05:30:00.000Z'),
      ),
    ).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });

  it('falls back to UTC for an unknown profile timezone', () => {
    expect(
      currentMonthInTimeZone(
        'Not/AZone',
        new Date('2026-12-15T12:00:00.000Z'),
      ),
    ).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });

  it('returns an explicit inclusive range unchanged', () => {
    expect(
      resolveDashboardPeriod(
        { start: '2026-01-01', end: '2026-03-31' },
        'Europe/Madrid',
      ),
    ).toEqual({ start: '2026-01-01', end: '2026-03-31' });
  });

  it('rejects a partial or inverted range with a 400', () => {
    expect(() =>
      resolveDashboardPeriod({ start: '2026-01-01' }, 'UTC'),
    ).toThrow(BadRequestException);
    expect(() =>
      resolveDashboardPeriod({ end: '2026-01-31' }, 'UTC'),
    ).toThrow(BadRequestException);
    expect(() =>
      resolveDashboardPeriod(
        { start: '2026-12-31', end: '2026-12-01' },
        'UTC',
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects a date that does not exist', () => {
    expect(() =>
      resolveDashboardPeriod(
        { start: '2026-02-31', end: '2026-03-31' },
        'UTC',
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects present but empty parameters instead of using the current month', () => {
    expect(() => resolveDashboardPeriod({ start: '' }, 'UTC')).toThrow(
      BadRequestException,
    );
    expect(() =>
      resolveDashboardPeriod({ start: '  ', end: '2026-12-31' }, 'UTC'),
    ).toThrow(BadRequestException);
  });
});
