import { BadRequestException, NotFoundException } from '@nestjs/common';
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

  it('creates a schedule attached to an owned card and rounds the amount', async () => {
    const { service, repo } = await setup();
    repo.findCard.mockResolvedValue(buildCard());
    repo.create.mockImplementation(async (value: Partial<ScheduledPayment>) => value);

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

  it('adds an expense to the linked credit card and rolls the date forward', async () => {
    const { service, repo } = await setup();
    const payment = buildPayment({ cardId: 3, amount: 25.5 });
    const card = buildCard({ balance: 100 });
    repo.findById.mockResolvedValue(payment);
    repo.findCard.mockResolvedValue(card);
    repo.saveCard.mockImplementation(async (value: Card) => value);
    repo.update.mockImplementation(async (value: ScheduledPayment) => value);

    const result = await service.markPaid(USER_ID, 1);

    expect(result.card?.balance).toBe(125.5);
    expect(result.payment.nextDueDate).toBe('2027-01-05');
  });

  it('pays credit-card debt down when the schedule is income and never goes below zero', async () => {
    const { service, repo } = await setup();
    const payment = buildPayment({
      direction: 'income',
      amount: 500,
      cardId: 3,
    });
    repo.findById.mockResolvedValue(payment);
    repo.findCard.mockResolvedValue(buildCard({ balance: 120 }));
    repo.saveCard.mockImplementation(async (value: Card) => value);
    repo.update.mockImplementation(async (value: ScheduledPayment) => value);

    const result = await service.markPaid(USER_ID, 1);

    expect(result.card?.balance).toBe(0);
  });

  it('rolls the schedule without touching a balance when no card is linked', async () => {
    const { service, repo } = await setup();
    repo.findById.mockResolvedValue(buildPayment({ cardId: null }));
    repo.update.mockImplementation(async (value: ScheduledPayment) => value);

    const result = await service.markPaid(USER_ID, 1);

    expect(result.card).toBeNull();
    expect(repo.saveCard).not.toHaveBeenCalled();
    expect(result.payment.nextDueDate).toBe('2027-01-05');
  });

  it('refuses to pay or edit a schedule of another account', async () => {
    const { service, repo } = await setup();
    repo.findById.mockResolvedValue(null);

    await expect(service.markPaid(USER_ID, 99)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.update(USER_ID, 99, { name: 'Mine' })).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });
});
