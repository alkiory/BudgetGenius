import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CardRepository } from '@adapters/cards/persistence/card.repository';
import { CardService } from '@application/cards/card.service';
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
