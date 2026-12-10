import { BadRequestException } from '@nestjs/common';
import { Card } from './card.entity';
import { insufficientFunds } from '@domain/payment/scheduled-payment-run.entity';

/** Stable code the web client maps to its localized "not enough money" text. */
export const INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS';

/** One rejection for every path that has to charge an account. */
export const insufficientFundsError = (): BadRequestException =>
  new BadRequestException({
    statusCode: 400,
    code: INSUFFICIENT_FUNDS,
    message: 'The selected account cannot cover this amount.',
  });

/** The part of a card a deposit needs to read. */
export type DepositCard = Pick<Card, 'type' | 'balance' | 'creditLimit'>;

const cents = (value: number): number => Number(Number(value).toFixed(2));

/**
 * Money a savings deposit takes out of an account.
 *
 * A deposit is an outflow, so a debit card loses available money while a
 * credit card grows its debt — the same signs every other expense uses.
 */
export const depositCardDelta = (card: DepositCard, amount: number): number => {
  const deposit = Math.abs(cents(amount));
  return card.type === 'credit' ? deposit : -deposit;
};

/** Money that comes back when a deposit is edited down or deleted. */
export const refundCardDelta = (card: DepositCard, amount: number): number =>
  -depositCardDelta(card, amount);

/** True when the account cannot pay this deposit right now. */
export const cannotCoverDeposit = (card: DepositCard, amount: number): boolean =>
  insufficientFunds({ direction: 'expense', amount: Math.abs(cents(amount)) }, card);

/** Applies a delta to a balance, keeping the two decimals the column stores. */
export const movedBalance = (balance: number, delta: number): number =>
  cents(Number(balance) + cents(delta));
