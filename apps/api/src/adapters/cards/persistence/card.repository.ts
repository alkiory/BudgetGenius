import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Card } from '@domain/card/card.entity';

/**
 * Every query carries the owner id: the numeric id alone never reaches a
 * card row, so a guessed id cannot read or erase someone else's card.
 */
@Injectable()
export class CardRepository {
  constructor(
    @InjectRepository(Card)
    private readonly repo: Repository<Card>,
  ) {}

  findByUser(userId: number): Promise<Card[]> {
    return this.repo.find({
      where: { user: { id: userId } },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  findById(id: number, userId: number): Promise<Card | null> {
    return this.repo.findOne({ where: { id, user: { id: userId } } });
  }

  countByUser(userId: number): Promise<number> {
    return this.repo.count({ where: { user: { id: userId } } });
  }

  create(card: Partial<Card>): Promise<Card> {
    return this.repo.save(this.repo.create(card));
  }

  update(card: Partial<Card>): Promise<Card> {
    return this.repo.save(card);
  }

  async delete(id: number, userId: number): Promise<void> {
    await this.repo.delete({ id, user: { id: userId } });
  }
}
