import { Test } from '@nestjs/testing';
import { ScheduledPaymentRepository } from '@adapters/payments/persistence/scheduled-payment.repository';
import {
  localDay,
  ScheduledPaymentAutomationService,
  todayIso,
} from '@application/payments/scheduled-payment-automation.service';
import { insufficientFunds } from '@domain/payment/scheduled-payment-run.entity';

const TODAY = '2026-12-10';

async function setup() {
  const repo = {
    findDue: jest.fn(),
    executeDueOccurrence: jest.fn(),
  };

  const moduleRef = await Test.createTestingModule({
    providers: [
      ScheduledPaymentAutomationService,
      { provide: ScheduledPaymentRepository, useValue: repo },
    ],
  }).compile();

  return {
    service: moduleRef.get(ScheduledPaymentAutomationService),
    repo,
  };
}

describe('insufficientFunds', () => {
  const expense = { direction: 'expense' as const, amount: 100 };

  it('accepts a debit card with enough money and rejects one without it', () => {
    expect(
      insufficientFunds(expense, {
        type: 'debit',
        balance: 100,
        creditLimit: null,
      }),
    ).toBe(false);
    expect(
      insufficientFunds(expense, {
        type: 'debit',
        balance: 99.99,
        creditLimit: null,
      }),
    ).toBe(true);
  });

  it('measures a credit card against the outstanding line', () => {
    expect(
      insufficientFunds(expense, {
        type: 'credit',
        balance: 400,
        creditLimit: 500,
      }),
    ).toBe(false);
    expect(
      insufficientFunds(expense, {
        type: 'credit',
        balance: 450,
        creditLimit: 500,
      }),
    ).toBe(true);
  });

  it('never fails money coming in, a card with no line or no card at all', () => {
    expect(
      insufficientFunds(
        { direction: 'income', amount: 100 },
        { type: 'debit', balance: 0, creditLimit: null },
      ),
    ).toBe(false);
    expect(
      insufficientFunds(expense, {
        type: 'credit',
        balance: 900,
        creditLimit: null,
      }),
    ).toBe(false);
    expect(insufficientFunds(expense, null)).toBe(false);
  });
});

describe('todayIso', () => {
  it('formats a date as the plain day the schedules store', () => {
    expect(todayIso(new Date('2026-12-10T23:30:00Z'))).toBe('2026-12-10');
  });
});

describe('localDay', () => {
  const late = new Date('2026-12-10T23:30:00Z');

  it('uses the calendar day of the owner, not the UTC day', () => {
    // UTC+14 is already on the next day at 23:30 UTC.
    expect(localDay('Pacific/Kiritimati', late)).toBe('2026-12-11');
    // UTC-5 is still on the same evening.
    expect(localDay('America/Bogota', late)).toBe('2026-12-10');
  });

  it('treats a missing or stale zone as UTC instead of stopping the sweep', () => {
    expect(localDay(null, late)).toBe('2026-12-10');
    expect(localDay('', late)).toBe('2026-12-10');
    expect(localDay('Mars/Olympus', late)).toBe('2026-12-10');
  });
});

describe('ScheduledPaymentAutomationService', () => {
  it('executes a due occurrence without any manual step', async () => {
    const { service, repo } = await setup();
    repo.findDue.mockResolvedValue([{ id: 1, userId: 7 }]);
    repo.executeDueOccurrence
      .mockResolvedValueOnce({ status: 'paid', occurrenceDate: TODAY })
      .mockResolvedValueOnce({ status: 'skipped', reason: 'not_due' });

    const summary = await service.runDue(TODAY);

    expect(repo.findDue).toHaveBeenCalledWith(
      TODAY,
      ScheduledPaymentAutomationService.MAX_SCHEDULES_PER_SWEEP,
    );
    expect(repo.executeDueOccurrence).toHaveBeenCalledWith({
      userId: 7,
      paymentId: 1,
      today: TODAY,
    });
    expect(summary).toMatchObject({ paid: 1, failed: 0, busy: false });
  });

  it('catches up every missed occurrence until the schedule is current', async () => {
    const { service, repo } = await setup();
    repo.findDue.mockResolvedValue([{ id: 1, userId: 7 }]);
    repo.executeDueOccurrence
      .mockResolvedValueOnce({ status: 'paid', occurrenceDate: '2026-12-08' })
      .mockResolvedValueOnce({ status: 'paid', occurrenceDate: '2026-12-09' })
      .mockResolvedValueOnce({ status: 'paid', occurrenceDate: TODAY })
      .mockResolvedValueOnce({ status: 'skipped', reason: 'not_due' });

    const summary = await service.runDue(TODAY);

    expect(repo.executeDueOccurrence).toHaveBeenCalledTimes(4);
    expect(summary.paid).toBe(3);
  });

  it('stops a schedule when it fails for lack of funds instead of skipping ahead', async () => {
    const { service, repo } = await setup();
    repo.findDue.mockResolvedValue([{ id: 1, userId: 7 }]);
    repo.executeDueOccurrence.mockResolvedValue({
      status: 'failed',
      occurrenceDate: TODAY,
      reason: 'insufficient_funds',
    });

    const summary = await service.runDue(TODAY);

    expect(repo.executeDueOccurrence).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ paid: 0, failed: 1 });
  });

  it('leaves an occurrence that already ran without touching it again', async () => {
    const { service, repo } = await setup();
    repo.findDue.mockResolvedValue([{ id: 1, userId: 7 }]);
    repo.executeDueOccurrence.mockResolvedValue({
      status: 'skipped',
      reason: 'already_ran',
    });

    const summary = await service.runDue(TODAY);

    expect(repo.executeDueOccurrence).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ paid: 0, failed: 0, skipped: 1 });
  });

  it('does nothing while a previous sweep is still running', async () => {
    const { service, repo } = await setup();
    let release: (value: unknown) => void = () => {};
    repo.findDue.mockResolvedValue([{ id: 1, userId: 7 }]);
    repo.executeDueOccurrence.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    const first = service.runDue(TODAY);
    const second = await service.runDue(TODAY);
    release({ status: 'skipped', reason: 'not_due' });
    await first;

    expect(second).toMatchObject({ busy: true });
    expect(repo.executeDueOccurrence).toHaveBeenCalledTimes(1);
  });

  it('uses the timezone of each owner when no day is pinned', async () => {
    const { service, repo } = await setup();
    repo.findDue.mockResolvedValue([
      { id: 1, userId: 7, timezone: 'Pacific/Kiritimati' },
      { id: 2, userId: 8, timezone: 'America/Bogota' },
    ]);
    repo.executeDueOccurrence.mockResolvedValue({
      status: 'skipped',
      reason: 'not_due',
    });

    await service.runDue(undefined, new Date('2026-12-10T23:30:00Z'));

    expect(repo.findDue).toHaveBeenCalledWith(
      '2026-12-10',
      ScheduledPaymentAutomationService.MAX_SCHEDULES_PER_SWEEP,
    );
    expect(repo.executeDueOccurrence).toHaveBeenNthCalledWith(1, {
      userId: 7,
      paymentId: 1,
      today: '2026-12-11',
    });
    expect(repo.executeDueOccurrence).toHaveBeenNthCalledWith(2, {
      userId: 8,
      paymentId: 2,
      today: '2026-12-10',
    });
  });

  it('processes nothing when no schedule is due', async () => {
    const { service, repo } = await setup();
    repo.findDue.mockResolvedValue([]);

    const summary = await service.runDue(TODAY);

    expect(summary).toEqual({ paid: 0, failed: 0, skipped: 0, busy: false });
    expect(repo.executeDueOccurrence).not.toHaveBeenCalled();
  });
});
