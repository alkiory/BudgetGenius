import { useTranslation } from "react-i18next";

/**
 * Income or expense, said in words instead of implied by colour.
 *
 * The ledger stores the type as the sign of `amount` (positive = income) and
 * never rewrites it when the row is shared, so this badge always reads the
 * stored sign. It makes a row whose sign is wrong visible on its own: the
 * number's colour and its `+`/`−` are easy to miss in a table.
 */
export function TransactionTypeBadge({ amount }: { amount: number }) {
  const { t } = useTranslation();
  const isIncome = Number(amount) >= 0;

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${
        isIncome
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
      }`}
    >
      {t(isIncome ? "transactions.income" : "transactions.expense")}
    </span>
  );
}
