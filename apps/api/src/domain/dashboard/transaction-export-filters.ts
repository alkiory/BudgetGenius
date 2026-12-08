/**
 * Filters the transactions page applies in the browser, forwarded to the
 * export endpoint so the downloaded file matches the table on screen.
 *
 * - Dates are calendar days (`YYYY-MM-DD`) and both ends are inclusive.
 * - `amount` keeps its ledger sign: expenses are negative, income positive.
 * - `categories` empty means "all", like the page's `["All"]`.
 */
export interface TransactionExportFilters {
  dateFrom?: string;
  dateTo?: string;
  categories?: string[];
  minAmount?: number;
  maxAmount?: number;
  type?: 'income' | 'expense';
}
