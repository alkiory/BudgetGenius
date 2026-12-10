import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { QueryFailedError } from 'typeorm';
import { CardRepository } from '@adapters/cards/persistence/card.repository';
import {
  CARD_LIMIT_REACHED,
  CardService,
} from '@application/cards/card.service';
import { Card } from '@domain/card/card.entity';

const USER_ID = 7;

function buildCard(overrides: Partial<Card> = {}): Card {
  return {
    id: 1,
    name: 'Main card',
    type: 'debit',
    last4: '1234',
    balance: 100,
    creditLimit: null,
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
    countByUser: jest.fn().mockResolvedValue(0),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  const moduleRef = await Test.createTestingModule({
    providers: [CardService, { provide: CardRepository, useValue: repo }],
  }).compile();

  return { service: moduleRef.get(CardService), repo };
}

describe('CardService', () => {
  it('lists only the cards of the requesting account', async () => {
    const { service, repo } = await setup();
    const cards = [buildCard()];
    repo.findByUser.mockResolvedValue(cards);

    await expect(service.list(USER_ID)).resolves.toBe(cards);
    expect(repo.findByUser).toHaveBeenCalledWith(USER_ID);
  });

  it('creates a debit card without a credit limit and rounds the balance', async () => {
    const { service, repo } = await setup();
    repo.create.mockImplementation(async (value: Partial<Card>) => value);

    const created = await service.create(USER_ID, {
      name: '  Wallet  ',
      type: 'debit',
      balance: 10.005,
      creditLimit: 500,
    });

    expect(created).toMatchObject({
      name: 'Wallet',
      type: 'debit',
      balance: 10.01,
      creditLimit: null,
      last4: null,
    });
    expect((created.user as { id: number }).id).toBe(USER_ID);
  });

  it('keeps the limit on a credit card', async () => {
    const { service, repo } = await setup();
    repo.create.mockImplementation(async (value: Partial<Card>) => value);

    const created = await service.create(USER_ID, {
      name: 'Visa',
      type: 'credit',
      last4: '9876',
      balance: 120.555,
      creditLimit: 1000.994,
    });

    expect(created).toMatchObject({
      type: 'credit',
      last4: '9876',
      balance: 120.56,
      creditLimit: 1000.99,
    });
  });

  it('stores the chosen color when creating a card', async () => {
    const { service, repo } = await setup();
    repo.create.mockImplementation(async (value: Partial<Card>) => value);

    const created = await service.create(USER_ID, {
      name: 'Visa',
      type: 'credit',
      color: 'blue',
    });

    expect(created).toMatchObject({ name: 'Visa', type: 'credit', color: 'blue' });
  });

  it.each([
    'red',
    'yellow',
    'lime',
    'emerald',
    'violet',
    'indigo',
    'sky',
    'rose',
    'fuchsia',
    'amber',
    'teal',
    'slate',
    'gray',
    'zinc',
    'stone',
    'sunset',
    'ocean',
    'aurora',
    'fire',
    'berry',
    'midnight',
    'tropical',
    'lavender',
  ])('stores %s color when creating a card', async (color) => {
    const { service, repo } = await setup();
    repo.create.mockImplementation(async (value: Partial<Card>) => value);

    const created = await service.create(USER_ID, {
      name: 'Savings',
      type: 'debit',
      color,
    });

    expect(created).toMatchObject({
      name: 'Savings',
      type: 'debit',
      color,
    });
  });

  it('keeps the stored color when no color arrives', async () => {
    const { service, repo } = await setup();
    const card = buildCard({ type: 'debit', color: 'purple' });
    repo.findById.mockResolvedValue(card);
    repo.update.mockImplementation(async (value: Partial<Card>) => value);

    const updated = await service.update(USER_ID, 1, { name: 'Renamed' });

    expect(updated).toMatchObject({ name: 'Renamed', color: 'purple' });
  });

  it('updates the color when it arrives', async () => {
    const { service, repo } = await setup();
    const card = buildCard({ type: 'debit', color: null });
    repo.findById.mockResolvedValue(card);
    repo.update.mockImplementation(async (value: Partial<Card>) => value);

    const updated = await service.update(USER_ID, 1, { color: 'green' });

    expect(updated).toMatchObject({ color: 'green' });
  });

  it('allows creating the fourth card when the account has three', async () => {
    const { service, repo } = await setup();
    repo.countByUser.mockResolvedValue(3);
    repo.create.mockImplementation(async (value: Partial<Card>) => value);

    const created = await service.create(USER_ID, {
      name: 'Fourth',
      type: 'debit',
    });

    expect(created).toMatchObject({ name: 'Fourth' });
    expect(repo.countByUser).toHaveBeenCalledWith(USER_ID);
  });

  it('rejects the fifth card without persisting it', async () => {
    const { service, repo } = await setup();
    repo.countByUser.mockResolvedValue(4);

    await expect(
      service.create(USER_ID, { name: 'Fifth', type: 'credit' }),
    ).rejects.toMatchObject({
      response: { statusCode: 400, code: CARD_LIMIT_REACHED },
    });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('allows creating again after a card was deleted', async () => {
    const { service, repo } = await setup();
    repo.countByUser.mockResolvedValue(3);
    repo.create.mockImplementation(async (value: Partial<Card>) => value);

    await expect(
      service.create(USER_ID, { name: 'Replacement', type: 'debit' }),
    ).resolves.toMatchObject({ name: 'Replacement' });
  });

  it('maps the database trigger violation to CARD_LIMIT_REACHED', async () => {
    const { service, repo } = await setup();
    repo.countByUser.mockResolvedValue(3);
    repo.create.mockRejectedValue(
      new QueryFailedError('INSERT INTO "cards"', [], {
        code: 'P0001',
        message: CARD_LIMIT_REACHED,
      } as never),
    );

    await expect(
      service.create(USER_ID, { name: 'Race', type: 'debit' }),
    ).rejects.toMatchObject({
      response: { statusCode: 400, code: CARD_LIMIT_REACHED },
    });
  });

  it('rethrows database errors that are not the card limit', async () => {
    const { service, repo } = await setup();
    repo.countByUser.mockResolvedValue(2);
    const dbError = new QueryFailedError('INSERT INTO "cards"', [], {
      code: '23505',
      message: 'duplicate key value violates unique constraint',
    } as never);
    repo.create.mockRejectedValue(dbError);

    await expect(
      service.create(USER_ID, { name: 'Duplicate', type: 'debit' }),
    ).rejects.toBe(dbError);
  });

  it('rethrows other P0001 violations from the same database', async () => {
    const { service, repo } = await setup();
    repo.countByUser.mockResolvedValue(2);
    const dbError = new QueryFailedError('INSERT INTO "cards"', [], {
      code: 'P0001',
      message: 'ANOTHER_RULE_REJECTED',
    } as never);
    repo.create.mockRejectedValue(dbError);

    await expect(
      service.create(USER_ID, { name: 'Blocked', type: 'debit' }),
    ).rejects.toBe(dbError);
  });

  it('edits only the fields that arrive and clears the limit on a switch to debit', async () => {
    const { service, repo } = await setup();
    const card = buildCard({ type: 'credit', creditLimit: 800, balance: 200 });
    repo.findById.mockResolvedValue(card);
    repo.update.mockImplementation(async (value: Partial<Card>) => value);

    const updated = await service.update(USER_ID, 1, {
      name: 'Everyday',
      type: 'debit',
      balance: 42.5,
    });

    expect(updated).toMatchObject({
      name: 'Everyday',
      type: 'debit',
      balance: 42.5,
      creditLimit: null,
      last4: '1234',
    });
  });

  it('refuses to edit a card that belongs to another account', async () => {
    const { service, repo } = await setup();
    repo.findById.mockResolvedValue(null);

    await expect(service.update(USER_ID, 99, { name: 'Mine' })).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('refuses to delete a card that belongs to another account', async () => {
    const { service, repo } = await setup();
    repo.findById.mockResolvedValue(null);

    await expect(service.remove(USER_ID, 99)).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('deletes an owned card', async () => {
    const { service, repo } = await setup();
    repo.findById.mockResolvedValue(buildCard());

    await expect(service.remove(USER_ID, 1)).resolves.toEqual({ id: 1 });
    expect(repo.delete).toHaveBeenCalledWith(1, USER_ID);
  });
});
