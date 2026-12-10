import {
  cannotCoverDeposit,
  depositCardDelta,
  movedBalance,
  refundCardDelta,
} from '@domain/card/deposit-card';

describe('savings deposit moves the account that paid it', () => {
  const debit = { type: 'debit' as const, balance: 1000, creditLimit: null };
  const credit = { type: 'credit' as const, balance: 100, creditLimit: 500 };

  it('takes the money out of a debit card and puts it back on a refund', () => {
    expect(movedBalance(debit.balance, depositCardDelta(debit, 40))).toBe(960);
    expect(movedBalance(960, refundCardDelta(debit, 40))).toBe(1000);
  });

  it('raises the debt of a credit card and lowers it on a refund', () => {
    expect(movedBalance(credit.balance, depositCardDelta(credit, 40))).toBe(140);
    expect(movedBalance(140, refundCardDelta(credit, 40))).toBe(100);
  });

  it('keeps the sign independent of the amount the row stores', () => {
    // Deposits are stored as negative amounts; the account sign must not flip.
    expect(depositCardDelta(debit, -40)).toBe(-40);
    expect(depositCardDelta(credit, -40)).toBe(40);
  });

  it('refuses a deposit the account cannot cover', () => {
    expect(cannotCoverDeposit({ ...debit, balance: 10 }, 40)).toBe(true);
    expect(cannotCoverDeposit({ ...debit, balance: 40 }, 40)).toBe(false);
    expect(cannotCoverDeposit({ ...credit, balance: 470, creditLimit: 500 }, 40)).toBe(true);
    expect(cannotCoverDeposit({ ...credit, balance: 300, creditLimit: null }, 400)).toBe(false);
  });
});
