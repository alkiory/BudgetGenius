import { Currency } from "@presentation/utils/currencyService";

// Phase 3 (Income → Transaction strangler facade):
// `recurrence` is the column Phase 1 added to the backend entity. Legacy
// expense rows are nullable (null = non-recurring); migrated income rows
// from `incomes` carry the original Income.recurrence value.
export type Transaction = {
  id: number;
  date: Date | string;
  description: string;
  category: string;
  amount: number;
  /** Optional legacy response metadata; the user's setting controls display currency. */
  currency?: Currency;
  recurrence: string | null;
  /**
   * Published to the family panel. The personal ledger never mixes another
   * member's rows, so this is what opts an entry into the group\'s view.
   */
  isShared?: boolean;
  /**
   * Account the row belongs to. The list can include rows published by other
   * family members, so the label says whose line it is.
   */
  owner?: {
    userId: number | null;
    name: string;
  };
};

// Phase 3 (T3.7 — type centralization): shape of a brand-new transaction
// payload that hasn't been persisted yet (no `id` assigned). Used by
// `createTransaction` / `createIncome` ports + services + presentation
// `AddTransactionForm` / `AddTransactionModal` so a future reshape of
// `Transaction` (adding a column, renaming a field) doesn't require
// touching 6+ call-sites that all inline-redefined the Omit.
export type NewTransactionInput = Omit<Transaction, "id">;

// Same rationale as `NewTransactionInput` but for update flows where any
// subset of fields can be PATCHed. Used by `updateTransaction` /
// `updateIncome` ports + services + `EditTransaction` / `TransactionForm`
// presentation components.
export type TransactionPatch = Partial<Transaction>;

// Phase 3 (Income → Transaction strangler facade):
// Backend `transactions.recurrence` accepts arbitrary strings for legacy
// compatibility, but the FRONTEND form surface a fixed enum so the filter
// chips, recurrence pickers, and `Bi-weekly` casing are all consistent.
// T3.5 + T3.6 reference this constant.
export const INCOME_RECURRENCES = [
  "One-time",
  "Daily",
  "Weekly",
  "Bi-weekly",
  "Monthly",
  "Quarterly",
  "Annually",
] as const;

export type IncomeRecurrence = (typeof INCOME_RECURRENCES)[number];

// Phase 3 (T3.6): UI union for recurrence filtering ("All" + the
// IncomeRecurrence subset). Lives in the entity file alongside
// IncomeRecurrence / TransactionTypeFilter so presentation
// components (filter-transaction-modal, incomePage) consume the
// alias instead of redefining the union locally.
export type RecurrenceFilter = "All" | IncomeRecurrence;

export interface RootPromise {
  transactions: Transaction[];
  meta: Meta;
}

export interface Meta {
  total: number;
  offset: string;
  limit: string;
  nextOffset: unknown;
}

// Phase 3 (T3.1): added categories that were Income-only and now flow
// through the unified transactions domain. Order preserved for "All" first
// so the existing filter chip rendering doesn't shift. Existing entries
// (Salary, Gifts, Income) are kept to maintain parity with legacy rows.
export const TRANSACTION_CATEGORIES = [
  "All",
  "Housing",
  "Food",
  "Transportation",
  "Entertainment",
  "Education",
  "Medical",
  "Rent",
  "Salary",
  "Dining",
  "Groceries",
  "Shopping",
  "Utilities",
  "Healthcare",
  "Income",
  "Freelance",
  "Investments",
  "Rental",
  "Business",
  "Refunds",
  "Other",
  "Gifts",
];

export type Category = (typeof TRANSACTION_CATEGORIES)[number];

/**
 * Curated list offered by the transaction form.
 *
 * The full enum above stays for legacy rows and filters, but the picker only
 * shows these plus whatever the user imported ("Import categories" in
 * Transactions / "Importar categoría"). The defaults used to be 21 rows long,
 * which turned the selector into an endless scroll and buried the categories
 * people actually use.
 */
export const DEFAULT_TRANSACTION_CATEGORIES: string[] = [
  "Housing",
  "Food",
  "Transportation",
  "Groceries",
  "Dining",
  "Utilities",
  "Shopping",
  "Entertainment",
  "Healthcare",
  "Salary",
  "Other",
];

// Phase 3 (T3.2): "income" | "expense" filter for transactions, used
// by `useFetchTransactions`'s incomePage strangler-facade to request
// only positive-amount rows from the backend via `?type=income`. Lives
// in the entity file alongside `Category` / `IncomeRecurrence` — it is
// a domain-level categorization, not a repository behavior.
export type TransactionTypeFilter = "income" | "expense";
