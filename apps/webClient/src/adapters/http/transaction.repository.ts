import {
  NewTransactionInput,
  TransactionPatch,
  TransactionTypeFilter,
} from "@domain/dashboard/transactions/transaction.entity";
import {
  TransactionExportFilters,
  TransactionRepository,
} from "@domain/dashboard/transactions/transactionRepository";
import type { ExportFormat, ExportLocale } from "@domain/dashboard/reports/reports.repository";
import api, { LONG_REQUEST_TIMEOUT_MS } from "@infrastructure/api.config";

/**
 * Only the filters the user actually set are sent: an empty date, the "All"
 * category sentinel and a zero amount bound all mean "no filter" on the
 * page, so forwarding them would narrow the file behind the table.
 */
function exportParams({
  format,
  locale,
  filters,
}: {
  format: ExportFormat;
  locale?: ExportLocale;
  filters: TransactionExportFilters;
}) {
  const categories = (filters.categories ?? [])
    .filter((category) => category !== "All")
    .join(",");

  return {
    format,
    ...(locale ? { locale } : {}),
    ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
    ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
    ...(categories ? { categories } : {}),
    ...((filters.minAmount ?? 0) > 0
      ? { minAmount: filters.minAmount ?? undefined }
      : {}),
    ...((filters.maxAmount ?? 0) > 0
      ? { maxAmount: filters.maxAmount ?? undefined }
      : {}),
  };
}

// Phase 3 (T3.2): HttpTransactionRepository forwards an optional `type`
// query param to the backend. The backend applies a sign-convention
// where-clause only when `type` is present (MoreThan(0) / LessThan(0)),
// so existing callers (transactionPage) that pass no `type` continue
// to receive the full transaction list untouched.
export const HttpTransactionRepository: TransactionRepository = {
  async getAll(
    offset: number,
    limit: number,
    type?: TransactionTypeFilter,
    scope?: "personal" | "group",
  ) {
    const response = await api.get("/transactions", {
      params: {
        offset,
        limit,
        ...(type ? { type } : {}),
        ...(scope === "group" ? { scope } : {}),
      },
    });
    return response.data;
  },

  async createTransaction({ dto }: { dto: NewTransactionInput }) {
    const response = await api.post("/transactions", dto);
    return response.data;
  },

  async importTransactions(transactions, options) {
    // The API stores a receipt keyed by (userId, Idempotency-Key) inside the
    // same transaction as the rows, so a retry that arrives after a timeout
    // returns the stored outcome instead of inserting the rows twice. The
    // caller passes a key derived from the file it is importing, so uploading
    // that same file again replays too; a random key stays as the fallback for
    // callers that have no file to hash.
    const idempotencyKey = options?.idempotencyKey ?? crypto.randomUUID();
    // The workbook's categories go in the same request: the API validates both
    // halves before writing either, and creates the rows, the receipt and the
    // categories in one transaction.
    const categories = options?.categories ?? [];
    const response = await api.post(
      "/transactions/import",
      { transactions, ...(categories.length ? { categories } : {}) },
      {
        timeout: LONG_REQUEST_TIMEOUT_MS,
        headers: { "Idempotency-Key": idempotencyKey },
      },
    );
    return response.data;
  },

  async updateTransaction({ dto }: { dto: TransactionPatch }) {
    const response = await api.put("/transactions", dto);
    return response.data;
  },

  async deleteTransaction(transactionId: number) {
    const response = await api.delete(`/transactions/${transactionId}`);
    return response.data;
  },

  async deleteAllTransactions(transactions: number[]) {
    const response = await api.delete(`/transactions/all`, {
      data: { transactions },
    });
    return response.data;
  },

  async exportTransactions({ format, locale, filters, scope }) {
    // `responseType: "blob"` must stay in sync with the controller's binary
    // response; otherwise axios tries to JSON-parse the file stream.
    const response = await api.get<Blob>("/transactions/export", {
      params: {
        ...exportParams({ format, locale, filters }),
        // The family panel downloads what it lists; a personal export omits
        // the parameter so older servers keep their default.
        ...(scope === "group" ? { scope } : {}),
      },
      responseType: "blob",
    });
    return response.data;
  },
};
