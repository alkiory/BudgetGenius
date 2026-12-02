import { Injectable, NotFoundException } from '@nestjs/common';
import { CardRepository } from '@adapters/cards/persistence/card.repository';
import { Card } from '@domain/card/card.entity';
import { User } from '@domain/user/user.entity';
import { CreateCardDto, UpdateCardDto } from './dto/card.dto';

/** Persisted money is kept at two decimals, like every other amount. */
const roundMoney = (value: number): number => Number(Number(value).toFixed(2));

@Injectable()
export class CardService {
  constructor(private readonly repo: CardRepository) {}

  list(userId: number): Promise<Card[]> {
    return this.repo.findByUser(userId);
  }

  create(userId: number, dto: CreateCardDto): Promise<Card> {
    const type = dto.type;
    return this.repo.create({
      name: dto.name.trim(),
      type,
      last4: dto.last4 ?? null,
      balance: roundMoney(dto.balance ?? 0),
      // A debit card has no limit to store; sending one with `type: debit`
      // is dropped instead of kept as a number the UI would never show.
      creditLimit: type === 'credit' ? roundMoney(dto.creditLimit ?? 0) : null,
      user: { id: userId } as User,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as Partial<Card>);
  }

  /**
   * Partial edit. Omitted fields keep their stored value; switching a card
   * to debit clears the credit limit so the two directions never disagree.
   */
  async update(userId: number, id: number, dto: UpdateCardDto): Promise<Card> {
    const card = await this.repo.findById(id, userId);
    if (!card) {
      throw new NotFoundException(`Card ${id} not found`);
    }

    const type = dto.type ?? card.type;
    card.name = dto.name?.trim() ?? card.name;
    card.type = type;
    if (dto.last4 !== undefined) {
      card.last4 = dto.last4;
    }
    if (dto.balance !== undefined) {
      card.balance = roundMoney(dto.balance);
    }
    if (type === 'debit') {
      card.creditLimit = null;
    } else if (dto.creditLimit !== undefined) {
      card.creditLimit = roundMoney(dto.creditLimit ?? 0);
    }
    card.updatedAt = new Date();

    return this.repo.update(card);
  }

  async remove(userId: number, id: number): Promise<{ id: number }> {
    const card = await this.repo.findById(id, userId);
    if (!card) {
      throw new NotFoundException(`Card ${id} not found`);
    }
    await this.repo.delete(id, userId);
    return { id };
  }
}
