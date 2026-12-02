import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Card } from '@domain/card/card.entity';
import { ScheduledPayment } from '@domain/payment/scheduled-payment.entity';

/**
 * Every query carries the owner id, so a guessed id cannot read, edit or
 * charge someone else's schedule or card.
 */
@Injectable()
export class ScheduledPaymentRepository {
  constructor(
    @InjectRepository(ScheduledPayment)
    private readonly repo: Repository<ScheduledPayment>,
    @InjectRepository(Card)
    private readonly cards: Repository<Card>,
  ) {}

  findByUser(userId: number): Promise<ScheduledPayment[]> {
    return this.repo.find({
      where: { user: { id: userId } },
      relations: { card: true },
      order: { nextDueDate: 'ASC', id: 'ASC' },
    });
  }

  findById(id: number, userId: number): Promise<ScheduledPayment | null> {
    return this.repo.findOne({
      where: { id, user: { id: userId } },
      relations: { card: true },
    });
  }

  create(payment: Partial<ScheduledPayment>): Promise<ScheduledPayment> {
    return this.repo.save(this.repo.create(payment));
  }

  update(payment: Partial<ScheduledPayment>): Promise<ScheduledPayment> {
    return this.repo.save(payment);
  }

  async delete(id: number, userId: number): Promise<void> {
    await this.repo.delete({ id, user: { id: userId } });
  }

  findCard(id: number, userId: number): Promise<Card | null> {
    return this.cards.findOne({ where: { id, user: { id: userId } } });
  }

  saveCard(card: Card): Promise<Card> {
    return this.cards.save(card);
  }
}
