import { BadRequestException } from '@nestjs/common';

/**
 * Inclusive calendar-day range used by the dashboard. The values are date-only
 * strings (`YYYY-MM-DD`) because `transactions.date` is a Postgres `date`, not
 * a timestamp: converting them to JS `Date` in the API process would make the
 * result depend on the server's timezone.
 */
export interface DashboardPeriod {
  start: string;
  end: string;
}

export interface DashboardPeriodQuery {
  start?: string;
  end?: string;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number): string => String(value).padStart(2, '0');

/** True only for a real calendar day in `YYYY-MM-DD`, not for 2026-02-31. */
export function isDateOnly(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  return new Date(Date.UTC(year, month - 1, day)).getUTCDate() === day;
}

function monthRange(year: number, month: number): DashboardPeriod {
  // `Date.UTC(year, month, 0)` is the last day of the previous (1-based)
  // month. This stays a pure calendar calculation, with no local timezone.
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${year}-${pad(month)}-01`,
    end: `${year}-${pad(month)}-${pad(lastDay)}`,
  };
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

/**
 * The calendar month in the user's profile timezone. `Intl` is used only to
 * decide which year/month is "now"; the boundaries themselves are date-only
 * values, so a transaction saved as 2026-12-01 never moves to November because
 * the API server runs in UTC.
 */
export function currentMonthInTimeZone(
  timeZone: string,
  now: Date = new Date(),
): DashboardPeriod {
  const zone = timeZone && isValidTimeZone(timeZone) ? timeZone : 'UTC';
  let year: number;
  let month: number;

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(now);
    year = Number(parts.find((part) => part.type === 'year')?.value);
    month = Number(parts.find((part) => part.type === 'month')?.value);
  } catch {
    // A profile can carry a stale IANA name. Falling back to UTC keeps the
    // endpoint available instead of turning a settings typo into a 500.
    if (zone !== 'UTC') return currentMonthInTimeZone('UTC', now);
    throw new BadRequestException('Invalid timezone.');
  }

  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return currentMonthInTimeZone('UTC', now);
  }
  return monthRange(year, month);
}

function normalizeQueryDate(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new BadRequestException(`Invalid dashboard ${label}.`);
  }
  return value.trim();
}

/**
 * Resolves the optional query pair. Both parameters must be present together;
 * `start` and `end` are inclusive, and an inverted or malformed range is a
 * client error (400), never a 500. With neither parameter, the dashboard uses
 * the current calendar month in the user's timezone.
 */
export function resolveDashboardPeriod(
  query: DashboardPeriodQuery,
  timeZone: string,
): DashboardPeriod {
  const hasStart = query.start !== undefined;
  const hasEnd = query.end !== undefined;
  const start = normalizeQueryDate(query.start, 'start');
  const end = normalizeQueryDate(query.end, 'end');

  if (!hasStart && !hasEnd) return currentMonthInTimeZone(timeZone);

  if (!hasStart || !hasEnd || !start || !end) {
    throw new BadRequestException(
      'Both start and end are required when filtering the dashboard.',
    );
  }
  if (!isDateOnly(start) || !isDateOnly(end)) {
    throw new BadRequestException(
      'Invalid dashboard date range. Use YYYY-MM-DD for start and end.',
    );
  }
  if (start >= end) {
    throw new BadRequestException(
      'Invalid dashboard date range. start must be before end.',
    );
  }

  return { start, end };
}
