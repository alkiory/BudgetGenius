import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Card } from '@domain/card/card.entity';
import { ScheduledPayment } from '@domain/payment/scheduled-payment.entity';
import { User } from '@domain/user/user.entity';
import { ScheduledPaymentRepository } from '@adapters/payments/persistence/scheduled-payment.repository';
import {
  CreateScheduledPaymentDto,
  UpdateScheduledPaymentDto,
} from './dto/scheduled-payment.dto';

// The date arithmetic lives with the entity so the persistence layer can roll
// the schedule forward inside its own transaction. Re-exported here because
// callers and tests have always imported it from the service.
export { advanceDueDate } from '@domain/payment/scheduled-payment.entity';

const roundMoney = (value: number): number => Number(Number(value).toFixed(2));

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
      category: dto.category?.trim() || 'Other',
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
    if (dto.category !== undefined) {
      payment.category = dto.category.trim() || 'Other';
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
   * Marks the pending occurrence as paid. The occurrence becomes a ledger row
   * (so it counts in the list, reports, budgets and the dashboard), the linked
   * card moves (an expense adds to what the card owes or spends, an income
   * pays debt down or adds money) and the next due date jumps one rhythm
   * forward. Without a card the ledger row is still written; only the card
   * figure has nowhere to land.
   *
   * `occurrenceDate` is the day the client is paying and is required. When the
   * schedule has already moved past it the request is refused with a 409
   * instead of paying the following month by mistake (double tap, stale tab).
   * A request without it is a 400 before anything is written, so there is no
   * path that pays an occurrence nobody asked for.
   */
  async markPaid(
    userId: number,
    id: number,
    occurrenceDate: string,
  ): Promise<{ payment: ScheduledPayment; card: Card | null }> {
    if (!occurrenceDate) {
      throw new BadRequestException('occurrenceDate is required');
    }

    let result;
    try {
      result = await this.repo.payOccurrence({
        userId,
        paymentId: id,
        occurrenceDate,
      });
    } catch (error) {
      // The unique (scheduledPaymentId, date) index is the last line of
      // defence against paying the same occurrence twice.
      const code = (error as { driverError?: { code?: string } })?.driverError
        ?.code;
      if (code === '23505') {
        throw new ConflictException('This occurrence was already paid');
      }
      throw error;
    }

    if (!result) {
      throw new NotFoundException(`Scheduled payment ${id} not found`);
    }
    if (result.status === 'stale') {
      throw new ConflictException(
        'This occurrence was already paid; refresh the schedule',
      );
    }
    return { payment: result.payment, card: result.card };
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
