import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ScheduledPaymentRepository } from '@adapters/payments/persistence/scheduled-payment.repository';
import {
  ScheduledPaymentService,
  advanceDueDate,
} from '@application/payments/scheduled-payment.service';
import { Card } from '@domain/card/card.entity';
import { ScheduledPayment } from '@domain/payment/scheduled-payment.entity';

const USER_ID = 7;

function buildPayment(
  overrides: Partial<ScheduledPayment> = {},
): ScheduledPayment {
  return {
    id: 1,
    name: 'Netflix',
    direction: 'expense',
    amount: 12.99,
    category: 'Entertainment',
    frequency: 'monthly',
    nextDueDate: '2026-12-05',
    cardId: null,
    card: null,
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    user: { id: USER_ID } as ScheduledPayment['user'],
    ...overrides,
  };
}

function buildCard(overrides: Partial<Card> = {}): Card {
  return {
    id: 3,
    name: 'Visa',
    type: 'credit',
    last4: '1234',
    balance: 100,
    creditLimit: 500,
    createdAt: new Date(),
    updatedAt: new Date(),
    user: { id: USER_ID } as Card['user'],
    ...overrides,
  };
}

async function setup() {
  const repo = {
    findByUser: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    findCard: jest.fn(),
    saveCard: jest.fn(),
    payOccurrence: jest.fn(),
  };

  const moduleRef = await Test.createTestingModule({
    providers: [
      ScheduledPaymentService,
      { provide: ScheduledPaymentRepository, useValue: repo },
    ],
  }).compile();

  return { service: moduleRef.get(ScheduledPaymentService), repo };
}

describe('advanceDueDate', () => {
  it('moves weekly and biweekly schedules by days', () => {
    expect(advanceDueDate('2026-12-05', 'weekly')).toBe('2026-12-12');
    expect(advanceDueDate('2026-12-05', 'biweekly')).toBe('2026-12-19');
  });

  it('clamps month-end dates instead of overflowing into the next month', () => {
    expect(advanceDueDate('2027-01-31', 'monthly')).toBe('2027-02-28');
    expect(advanceDueDate('2028-02-29', 'yearly')).toBe('2029-02-28');
  });
});

describe('ScheduledPaymentService', () => {
  it('lists only the schedules of the requesting account', async () => {
    const { service, repo } = await setup();
    const items = [buildPayment()];
    repo.findByUser.mockResolvedValue(items);

    await expect(service.list(USER_ID)).resolves.toBe(items);
    expect(repo.findByUser).toHaveBeenCalledWith(USER_ID);
  });

  it('creates a schedule attached to an owned card, rounds the amount and defaults the category', async () => {
    const { service, repo } = await setup();
    repo.findCard.mockResolvedValue(buildCard());
    repo.create.mockImplementation(
      async (value: Partial<ScheduledPayment>) => value,
    );

    const created = await service.create(USER_ID, {
      name: '  Netflix  ',
      direction: 'expense',
      amount: 12.994,
      frequency: 'monthly',
      nextDueDate: '2026-12-05',
      cardId: 3,
    });

    expect(created).toMatchObject({
      name: 'Netflix',
      amount: 12.99,
      category: 'Other',
      cardId: 3,
      active: true,
    });
    expect(repo.findCard).toHaveBeenCalledWith(3, USER_ID);
  });

  it('rejects a card that belongs to another account', async () => {
    const { service, repo } = await setup();
    repo.findCard.mockResolvedValue(null);

    await expect(
      service.create(USER_ID, {
        name: 'Rent',
        direction: 'expense',
        amount: 900,
        frequency: 'monthly',
        nextDueDate: '2026-12-01',
        cardId: 99,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('pays the occurrence the client saw and returns the moved card', async () => {
    const { service, repo } = await setup();
    const payment = buildPayment({ cardId: 3, amount: 25.5 });
    const card = buildCard({ balance: 125.5 });
    repo.payOccurrence.mockResolvedValue({
      status: 'paid',
      payment: { ...payment, nextDueDate: '2027-01-05' },
      card,
    });

    const result = await service.markPaid(USER_ID, 1, '2026-12-05');

    expect(repo.payOccurrence).toHaveBeenCalledWith({
      userId: USER_ID,
      paymentId: 1,
      occurrenceDate: '2026-12-05',
    });
    expect(result.card?.balance).toBe(125.5);
    expect(result.payment.nextDueDate).toBe('2027-01-05');
  });

  it('works without a card: the ledger row is still written by the repository', async () => {
    const { service, repo } = await setup();
    repo.payOccurrence.mockResolvedValue({
      status: 'paid',
      payment: buildPayment({ cardId: null, nextDueDate: '2027-01-05' }),
      card: null,
    });

    const result = await service.markPaid(USER_ID, 1, '2026-12-05');

    expect(result.card).toBeNull();
    expect(result.payment.nextDueDate).toBe('2027-01-05');
  });

  it('refuses a payment with no occurrence date before writing anything', async () => {
    const { service, repo } = await setup();

    await expect(service.markPaid(USER_ID, 1, '')).rejects.toThrow(
      BadRequestException,
    );
    expect(repo.payOccurrence).not.toHaveBeenCalled();
  });

  it('refuses an occurrence that was already paid instead of paying the next one', async () => {
    const { service, repo } = await setup();
    repo.payOccurrence.mockResolvedValue({
      status: 'stale',
      payment: buildPayment({ nextDueDate: '2027-01-05' }),
    });

    await expect(service.markPaid(USER_ID, 1, '2026-12-05')).rejects.toThrow(
      ConflictException,
    );
  });

  it('maps the unique occurrence index to a conflict', async () => {
    const { service, repo } = await setup();
    repo.payOccurrence.mockRejectedValue({
      driverError: { code: '23505' },
    });

    await expect(service.markPaid(USER_ID, 1, '2026-12-05')).rejects.toThrow(
      ConflictException,
    );
  });

  it('refuses to pay or edit a schedule of another account', async () => {
    const { service, repo } = await setup();
    repo.findById.mockResolvedValue(null);
    repo.payOccurrence.mockResolvedValue(null);

    await expect(service.markPaid(USER_ID, 99, '2026-12-05')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.update(USER_ID, 99, { name: 'Mine' })).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });
});
