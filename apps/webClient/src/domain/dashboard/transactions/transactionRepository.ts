import {
  NewTransactionInput,
  RootPromise,
  TransactionPatch,
  Transaction,
  TransactionTypeFilter,
} from "./transaction.entity";

// Phase 3 (T3.2): extended getAll to accept an optional `type` filter
// so the incomePage strangler-facade can request only positive-amount
// rows from the backend via `?type=income`. The optional shape keeps
// existing callers (transactionPage) untouched. The `TransactionTypeFilter`
// alias itself lives in `./transaction.entity` (sibling domain file)
// alongside `Category` and `IncomeRecurrence` — re-imported here so the
// port signature stays as the single source of truth.

export interface TransactionRepository {
  getAll(
    offset: number,
    limit: number,
    type?: TransactionTypeFilter,
  ): Promise<RootPromise>;
  createTransaction({
    dto,
  }: {
    dto: NewTransactionInput;
  }): Promise<Transaction>;
  importTransactions(
    transactions: NewTransactionInput[],
    // The import carries an idempotency key so retries and re-uploads of the
    // same file replay the stored outcome instead of inserting twice, and the
    // workbook's categories so both are written together.
    options?: {
      idempotencyKey?: string;
      categories?: Array<{ name: string; value: number }>;
    },
  ): Promise<{
    created: number;
    createdCount?: number;
    skippedDuplicates?: number;
    replayed?: boolean;
  }>;
  updateTransaction({
    dto,
  }: {
    dto: TransactionPatch;
  }): Promise<Transaction>;
  deleteTransaction(transactionId: number): Promise<void>;
  deleteAllTransactions(transactionId: number[]): Promise<void>;
}
