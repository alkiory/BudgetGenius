import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Card } from '@domain/card/card.entity';
import {
  PaymentFrequency,
  ScheduledPayment,
} from '@domain/payment/scheduled-payment.entity';
import { User } from '@domain/user/user.entity';
import { ScheduledPaymentRepository } from '@adapters/payments/persistence/scheduled-payment.repository';
import {
  CreateScheduledPaymentDto,
  UpdateScheduledPaymentDto,
} from './dto/scheduled-payment.dto';

const roundMoney = (value: number): number => Number(Number(value).toFixed(2));

/**
 * Moves an ISO day forward by one rhythm. Month-based rhythms clamp to the
 * last day of the target month (31 Jan + 1 month = 28/29 Feb) and then keep
 * the clamped day, so a payment never drifts into the next month.
 */
export const advanceDueDate = (
  iso: string,
  frequency: PaymentFrequency,
): string => {
  const [year, month, day] = iso.split('-').map(Number);
  if (frequency === 'weekly' || frequency === 'biweekly') {
    const date = new Date(Date.UTC(year, month - 1, day));
    date.setUTCDate(date.getUTCDate() + (frequency === 'weekly' ? 7 : 14));
    return date.toISOString().slice(0, 10);
  }

  const months = frequency === 'yearly' ? 12 : 1;
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
};

@Injectable()
export class ScheduledPaymentService {
  constructor(private readonly repo: ScheduledPaymentRepository) {}

  list(userId: number): Promise<ScheduledPayment[]> {
    return this.repo.findByUser(userId);
  }

  async create(
    userId: number,
    dto: CreateScheduledPaymentDto,
  ): Promise<ScheduledPayment> {
    const card = await this.resolveCard(userId, dto.cardId);
    return this.repo.create({
      name: dto.name.trim(),
      direction: dto.direction,
      amount: roundMoney(dto.amount),
      frequency: dto.frequency,
      nextDueDate: dto.nextDueDate,
      cardId: card?.id ?? null,
      active: dto.active ?? true,
      user: { id: userId } as User,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as Partial<ScheduledPayment>);
  }

  /** Partial edit; omitted fields keep what is stored. */
  async update(
    userId: number,
    id: number,
    dto: UpdateScheduledPaymentDto,
  ): Promise<ScheduledPayment> {
    const payment = await this.repo.findById(id, userId);
    if (!payment) {
      throw new NotFoundException(`Scheduled payment ${id} not found`);
    }

    if (dto.cardId !== undefined) {
      const card = await this.resolveCard(userId, dto.cardId);
      payment.cardId = card?.id ?? null;
      payment.card = card ?? null;
    }
    if (dto.name !== undefined) {
      payment.name = dto.name.trim();
    }
    if (dto.direction !== undefined) {
      payment.direction = dto.direction;
    }
    if (dto.amount !== undefined) {
      payment.amount = roundMoney(dto.amount);
    }
    if (dto.frequency !== undefined) {
      payment.frequency = dto.frequency;
    }
    if (dto.nextDueDate !== undefined) {
      payment.nextDueDate = dto.nextDueDate;
    }
    if (dto.active !== undefined) {
      payment.active = dto.active;
    }
    payment.updatedAt = new Date();

    return this.repo.update(payment);
  }

  async remove(userId: number, id: number): Promise<{ id: number }> {
    const payment = await this.repo.findById(id, userId);
    if (!payment) {
      throw new NotFoundException(`Scheduled payment ${id} not found`);
    }
    await this.repo.delete(id, userId);
    return { id };
  }

  /**
   * Marks the pending occurrence as paid: the linked card moves (an expense
   * adds to what the card owes or spends, an income pays debt down or adds
   * money) and the next due date jumps one rhythm forward. Without a card
   * the occurrence is only rolled forward; balances are never touched by a
   * payment that has nowhere to land.
   */
  async markPaid(
    userId: number,
    id: number,
  ): Promise<{ payment: ScheduledPayment; card: Card | null }> {
    const payment = await this.repo.findById(id, userId);
    if (!payment) {
      throw new NotFoundException(`Scheduled payment ${id} not found`);
    }

    let card: Card | null = null;
    if (payment.cardId) {
      card = await this.repo.findCard(payment.cardId, userId);
      if (card) {
        card.balance = roundMoney(
          payment.direction === 'expense'
            ? card.balance + payment.amount
            : card.type === 'credit'
            ? Math.max(card.balance - payment.amount, 0)
            : card.balance + payment.amount,
        );
        card.updatedAt = new Date();
        card = await this.repo.saveCard(card);
      }
    }

    payment.nextDueDate = advanceDueDate(
      payment.nextDueDate,
      payment.frequency,
    );
    payment.updatedAt = new Date();
    const updated = await this.repo.update(payment);

    return { payment: updated, card };
  }

  /** The card must belong to the same account; a foreign id is rejected. */
  private async resolveCard(
    userId: number,
    cardId?: number | null,
  ): Promise<Card | null> {
    if (cardId == null) {
      return null;
    }
    const card = await this.repo.findCard(cardId, userId);
    if (!card) {
      throw new BadRequestException(`Card ${cardId} not found`);
    }
    return card;
  }
}
