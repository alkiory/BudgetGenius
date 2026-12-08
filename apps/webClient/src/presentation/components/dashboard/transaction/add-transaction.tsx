import { useDecimalInput } from "@adapters/hooks/useDecimalInput";
import { HttpExpenseCategoryRepository } from "@adapters/http/expense-category.repository";
import { useFetchFamily } from "@adapters/query/family";
import { RootState } from "@adapters/store/rootStore";
import {
  DEFAULT_TRANSACTION_CATEGORIES,
  NewTransactionInput,
} from "@domain/dashboard/transactions/transaction.entity";
import { Button } from "@presentation/components/ui/button";
import { Checkbox } from "@presentation/components/ui/checkbox";
import { Input } from "@presentation/components/ui/input";
import { Label } from "@presentation/components/ui/label";
import { Select } from "@presentation/components/ui/select";
import { Currency, currencyService } from "@presentation/utils/currencyService";
import { errorToast } from "@presentation/utils/toast";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";

function toDateInputValue(value: Date | string): string {
  if (typeof value === "string") {
    const dateOnly = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    if (dateOnly) return dateOnly;
  }
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

interface AddTransactionFormProps {
  onSubmit: (transaction: NewTransactionInput) => void;
  onCancel: () => void;
}

export default function AddTransactionForm({
  onSubmit,
  onCancel,
}: AddTransactionFormProps) {
  const { t } = useTranslation();
  const userSetting = useSelector((state: RootState) => state.userSettings);
  const user = useSelector((state: RootState) => state.auth.user);
  const userCurrency = (userSetting?.settings?.currency || "EUR") as Currency;

  // A movement is only shared when there is a family to share it with, so the
  // switch stays hidden for everybody else. Its starting value comes from the
  // "my transactions are shared" answer in the family panel.
  const { data: family } = useFetchFamily({ live: false });
  const defaultShared =
    family?.members.find((member) => member.userId === user?.id)?.sharing
      .transactions ?? false;
  const { data: importedCategories = [] } = useQuery({
    queryKey: ["user-expense-categories"],
    queryFn: HttpExpenseCategoryRepository.getAll,
    staleTime: 60_000,
  });
  const [transactionType, setTransactionType] = useState<"income" | "expense">(
    "expense",
  );
  const [formData, setFormData] = useState<NewTransactionInput>({
    date: toDateInputValue(new Date()),
    category: "Other",
    description: "",
    amount: undefined as unknown as number,
    currency: userCurrency,
    // Required by `Transaction` even though the form has no recurrence
    // UI; `null` per the entity docstring (legacy non-recurring = nullable).
    recurrence: null,
  });

  // Curated defaults plus the categories the user imported; a legacy row's
  // own category is kept selectable when editing.
  const categoryOptions = Array.from(
    new Set([
      ...DEFAULT_TRANSACTION_CATEGORIES,
      ...importedCategories.map((category) => category.name),
      ...(formData.category ? [formData.category] : []),
    ]),
  );

  const amountInput = useDecimalInput({
    initial: undefined,
    currency: userCurrency,
  });

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Parse at submit time — intermediate keystrokes resolve correctly.
    const parsedAtSubmit = amountInput.parseNumber();
    const absAmount = Math.abs(parsedAtSubmit);

    if (Number.isNaN(absAmount) || absAmount === 0) {
      errorToast(t("transactions.zeroAmountMsg"), 3000, "invalid-amount");
      return;
    }

    if (!currencyService.validateAmount(absAmount, userCurrency)) {
      errorToast(
        t("transactions.invalidCurrencyAmount"),
        3000,
        "invalid-amount",
      );
      return;
    }

    // Apply sign: expense → negative, income → positive
    const signedAmount = transactionType === "expense" ? -absAmount : absAmount;

    onSubmit({
      ...formData,
      amount: signedAmount,
      currency: userCurrency,
      isShared: formData.isShared ?? defaultShared,
      date: new Date(`${formData.date}T00:00:00.000Z`),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Income / Expense Toggle */}
      <div className="space-y-2">
        <Label>{t("transactions.type")}</Label>
        <div className="flex gap-1 rounded-xl border border-slate-200/80 bg-slate-100/60 p-1 dark:border-white/10 dark:bg-white/[0.04]">
          <button
            type="button"
            data-testid="type-expense"
            onClick={() => setTransactionType("expense")}
            className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              transactionType === "expense"
                ? "bg-rose-500/15 text-rose-700 ring-1 ring-inset ring-rose-400/30 dark:bg-rose-400/15 dark:text-rose-300"
                : "text-slate-500 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100"
            }`}
          >
            {t("transactions.expense")}
          </button>
          <button
            type="button"
            data-testid="type-income"
            onClick={() => setTransactionType("income")}
            className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              transactionType === "income"
                ? "bg-emerald-500/15 text-emerald-700 ring-1 ring-inset ring-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-300"
                : "text-slate-500 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100"
            }`}
          >
            {t("transactions.income")}
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="category">{t("transactions.category")}</Label>
        <Select
          id="category"
          name="category"
          value={formData.category}
          onChange={(value) =>
            setFormData((previous) => ({ ...previous, category: value }))
          }
          options={[
            { value: "Other", label: t("categories.other") },
            ...categoryOptions
              .filter(
                (category) => category !== "Todos" && category !== "Other",
              )
              .map((category) => ({
                value: category,
                label: t(`categories.${category.toLowerCase()}`, {
                  defaultValue: category,
                }),
              })),
          ]}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="date">{t("transactions.date")}</Label>
        <Input
          id="date"
          name="date"
          type="date"
          value={toDateInputValue(formData.date)}
          onChange={handleChange}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">{t("transactions.description")}</Label>
        <Input
          id="description"
          name="description"
          value={formData.description}
          onChange={handleChange}
          placeholder={t("transactions.enterDescription")}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="amount">{t("transactions.amount")}</Label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
            {amountInput.symbol}
          </span>
          <Input
            id="amount"
            name="amount"
            type="text"
            inputMode="decimal"
            // Controlled by `useDecimalInput`'s raw buffer so the user's
            // typing (including the `.` or `,` they just pressed) is
            // preserved character-for-character.
            step={
              amountInput.precision === 0 ? 1 : 1 / 10 ** amountInput.precision
            }
            value={amountInput.text}
            onChange={(e) => {
              amountInput.setText(e.target.value);
            }}
            aria-label={t("transactions.amount")}
            aria-invalid={amountInput.text !== "" && !amountInput.isValid()}
            className="pl-7"
            placeholder={amountInput.livePreview() || "0.00"}
            required
          />
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("transactions.amountHint")}
        </p>
      </div>

      {family && (
        <div className="space-y-1 rounded-xl border border-slate-200/80 p-3 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Checkbox
              id="isShared"
              checked={formData.isShared ?? defaultShared}
              onChange={(event) =>
                setFormData((previous) => ({
                  ...previous,
                  isShared: event.target.checked,
                }))
              }
            />
            <Label htmlFor="isShared">
              {t("transactions.shareWithGroup")}
            </Label>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t("transactions.shareWithGroupHint")}
          </p>
        </div>
      )}

      <div className="sticky bottom-0 z-10 -mx-1 mt-6 flex justify-end gap-2 border-t border-slate-200/80 bg-slate-50/95 px-1 py-3 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-800/95">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button type="submit">{t("transactions.addTransaction")}</Button>
      </div>
    </form>
  );
}
