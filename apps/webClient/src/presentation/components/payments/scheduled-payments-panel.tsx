import { useUserSettings } from "@adapters/hooks/useUserSettings";
import { HttpExpenseCategoryRepository } from "@adapters/http/expense-category.repository";
import { useCards } from "@adapters/query/cards";
import {
  useCreateScheduledPayment,
  useDeleteScheduledPayment,
  usePayScheduledPayment,
  useScheduledPayments,
  useUpdateScheduledPayment,
} from "@adapters/query/scheduled-payments";
import { DEFAULT_TRANSACTION_CATEGORIES } from "@domain/dashboard/transactions/transaction.entity";
import {
  daysUntil,
  PaymentDirection,
  PaymentFrequency,
  ScheduledPayment,
  ScheduledPaymentInput,
  todayIso,
} from "@domain/payments/scheduled-payment.entity";
import { ConfirmModal } from "@presentation/components/modal/confirm-modal";
import { Modal } from "@presentation/components/modal/modal";
import PaymentsLoading from "@presentation/components/payments/payments-loading";
import {
  Banknote,
  Calendar,
  Check,
  CreditCard,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "@presentation/components/ui/animated-icons";
import { AnimatedNumber } from "@presentation/components/ui/animated-number";
import { Button } from "@presentation/components/ui/button";
import { Input } from "@presentation/components/ui/input";
import { Label } from "@presentation/components/ui/label";
import { PageHeader } from "@presentation/components/ui/page-header";
import { Select } from "@presentation/components/ui/select";
import { Currency, currencyService } from "@presentation/utils/currencyService";
import { useMarkFeatureSeen } from "@presentation/utils/featureSeen";
import { errorToast, successToast } from "@presentation/utils/toast";
import { useQuery } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";

const parseAmount = (value: string): number => {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? Math.max(parsed, 0) : 0;
};

const FREQUENCIES: PaymentFrequency[] = [
  "weekly",
  "biweekly",
  "monthly",
  "yearly",
];

interface PaymentFormProps {
  payment?: ScheduledPayment | null;
  onDone: () => void;
}

function PaymentForm({ payment, onDone }: PaymentFormProps) {
  const { t } = useTranslation();
  const { data: cards } = useCards();
  const createPayment = useCreateScheduledPayment();
  const updatePayment = useUpdateScheduledPayment();

  const [name, setName] = useState(payment?.name ?? "");
  const [direction, setDirection] = useState<PaymentDirection>(
    payment?.direction ?? "expense",
  );
  const [amount, setAmount] = useState(payment ? String(payment.amount) : "");
  const [category, setCategory] = useState(payment?.category ?? "Other");
  const { data: importedCategories = [] } = useQuery({
    queryKey: ["user-expense-categories"],
    queryFn: HttpExpenseCategoryRepository.getAll,
    staleTime: 60_000,
  });
  const [frequency, setFrequency] = useState<PaymentFrequency>(
    payment?.frequency ?? "monthly",
  );
  const [nextDueDate, setNextDueDate] = useState(
    payment?.nextDueDate ?? todayIso(),
  );
  const [cardId, setCardId] = useState(
    payment?.cardId != null ? String(payment.cardId) : "",
  );

  const isSaving = createPayment.isPending || updatePayment.isPending;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || !nextDueDate) return;

    const payload: ScheduledPaymentInput = {
      name: trimmedName,
      direction,
      amount: parseAmount(amount),
      category,
      frequency,
      nextDueDate,
      cardId: cardId ? Number(cardId) : null,
    };

    try {
      if (payment) {
        await updatePayment.mutateAsync({ id: payment.id, payment: payload });
        successToast(t("payments.updated"), 3000, "payment-saved");
      } else {
        await createPayment.mutateAsync(payload);
        successToast(t("payments.created"), 3000, "payment-saved");
      }
      onDone();
    } catch {
      errorToast(t("payments.saveError"), 3000, "payment-saved");
    }
  };

  const cardOptions = [
    { value: "", label: t("payments.noCard") },
    ...(cards ?? []).map((card) => ({
      value: String(card.id),
      label: card.last4 ? `${card.name} · ${card.last4}` : card.name,
    })),
  ];

  // The same curated defaults plus imported categories the transaction form
  // offers: the schedule's ledger row is filed exactly like a manual row.
  const categoryOptions = Array.from(
    new Set([
      ...DEFAULT_TRANSACTION_CATEGORIES,
      ...importedCategories.map((item) => item.name),
      ...(category ? [category] : []),
    ]),
  ).map((value) => ({
    value,
    label: t(`categories.${value.toLowerCase()}`, { defaultValue: value }),
  }));

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <div className="space-y-2">
        <Label htmlFor="payment-name">{t("payments.name")}</Label>
        <Input
          id="payment-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("payments.namePlaceholder")}
          maxLength={80}
          required
        />
      </div>

      <Select
        label={t("payments.direction")}
        value={direction}
        onChange={(value) => setDirection(value as PaymentDirection)}
        options={[
          { value: "expense", label: t("payments.expense") },
          { value: "income", label: t("payments.income") },
        ]}
      />

      <div className="space-y-2">
        <Select
          label={t("payments.category")}
          value={category}
          onChange={setCategory}
          options={categoryOptions}
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("payments.categoryHint")}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="payment-amount">{t("payments.amount")}</Label>
          <Input
            id="payment-amount"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            required
          />
        </div>

        <Select
          label={t("payments.frequency")}
          value={frequency}
          onChange={(value) => setFrequency(value as PaymentFrequency)}
          options={FREQUENCIES.map((value) => ({
            value,
            label: t(`payments.frequencies.${value}`),
          }))}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="payment-date">{t("payments.nextDate")}</Label>
          <Input
            id="payment-date"
            type="date"
            value={nextDueDate}
            onChange={(event) => setNextDueDate(event.target.value)}
            required
          />
        </div>

        <Select
          label={t("payments.card")}
          value={cardId}
          onChange={setCardId}
          options={cardOptions}
        />
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        {t("payments.cardHint")}
      </p>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {t("payments.cancel")}
        </Button>
        <Button type="submit" variant="primary" disabled={isSaving}>
          {isSaving ? t("payments.saving") : t("payments.save")}
        </Button>
      </div>
    </form>
  );
}

export function ScheduledPaymentsPanel() {
  const { t, i18n } = useTranslation();
  useMarkFeatureSeen("payments");
  const settings = useUserSettings();
  const currency = (settings?.currency || "EUR") as Currency;

  const { data: payments, isLoading } = useScheduledPayments();
  const payPayment = usePayScheduledPayment();
  const updatePayment = useUpdateScheduledPayment();
  const deletePayment = useDeleteScheduledPayment();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduledPayment | null>(null);
  const [paymentToDelete, setPaymentToDelete] =
    useState<ScheduledPayment | null>(null);

  const formatMoney = (value: number) =>
    currencyService.formatCurrency(value, currency, false).formatted;

  const formatDay = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(i18n.language, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  const openNew = () => {
    setEditing(null);
    setIsFormOpen(true);
  };

  const openEdit = (payment: ScheduledPayment) => {
    setEditing(payment);
    setIsFormOpen(true);
  };

  const handlePay = (payment: ScheduledPayment) => {
    payPayment.mutate(
      { id: payment.id, occurrenceDate: payment.nextDueDate },
      {
        onSuccess: () =>
          successToast(
            t("payments.paid", {
              name: payment.name,
              date: formatDay(payment.nextDueDate),
            }),
            3000,
            "payment-paid",
          ),
        onError: () => errorToast(t("payments.payError"), 3000, "payment-paid"),
      },
    );
  };

  /**
   * Pausing keeps the schedule and its date; it just stops counting as
   * pending. Reactivating puts it back in the list with the same figures.
   */
  const handleToggleActive = (payment: ScheduledPayment) => {
    updatePayment.mutate(
      { id: payment.id, payment: { active: !payment.active } },
      {
        onSuccess: () =>
          successToast(
            payment.active
              ? t("payments.pausedToast", { name: payment.name })
              : t("payments.resumedToast", { name: payment.name }),
            3000,
            "payment-toggled",
          ),
        onError: () =>
          errorToast(t("payments.toggleError"), 3000, "payment-toggled"),
      },
    );
  };

  const handleDelete = (payment: ScheduledPayment) => {
    setPaymentToDelete(payment);
  };

  const activePayments = (payments ?? []).filter((payment) => payment.active);
  const pausedPayments = (payments ?? []).filter((payment) => !payment.active);
  // Paused schedules stay visible at the end of the list, so they can be
  // brought back instead of disappearing the moment they are paused.
  const orderedPayments = [...activePayments, ...pausedPayments];
  const dueSoon = activePayments.filter((payment) => {
    const days = daysUntil(payment.nextDueDate);
    return days >= 0 && days <= 30;
  });
  const sumOf = (items: ScheduledPayment[], direction: PaymentDirection) =>
    items
      .filter((payment) => payment.direction === direction)
      .reduce((total, payment) => total + payment.amount, 0);

  // "hoy", "mañana", "en 5 días", "hace 3 días": the platform's own
  // relative wording keeps singular and plural right in both languages.
  const relativeDays = new Intl.RelativeTimeFormat(i18n.language, {
    numeric: "auto",
  });
  const dueLabel = (iso: string) => {
    const days = daysUntil(iso);
    const tone =
      days < 0
        ? "text-rose-600 dark:text-rose-300"
        : days <= 7
        ? "text-amber-600 dark:text-amber-300"
        : "text-slate-500 dark:text-slate-400";
    return { text: relativeDays.format(days, "day"), tone };
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("payments.title")}
        description={t("payments.description")}
        featureKey="payments"
      >
        <Button variant="primary" onClick={openNew} className="gap-1">
          <Plus className="h-4 w-4" />
          {t("payments.add")}
        </Button>
      </PageHeader>

      {isLoading ? (
        <PaymentsLoading />
      ) : orderedPayments.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-300/80 bg-white/90 p-4 shadow-[0_14px_30px_-24px_rgb(15_23_42_/_0.45)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                {t("payments.pendingCount")}
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                <AnimatedNumber
                  value={activePayments.length}
                  format={(value) => String(Math.round(value))}
                />
              </p>
            </div>
            <div className="rounded-2xl border border-slate-300/80 bg-white/90 p-4 shadow-[0_14px_30px_-24px_rgb(15_23_42_/_0.45)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                {t("payments.toPay30")}
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                <AnimatedNumber
                  value={sumOf(dueSoon, "expense")}
                  format={formatMoney}
                />
              </p>
            </div>
            <div className="rounded-2xl border border-slate-300/80 bg-white/90 p-4 shadow-[0_14px_30px_-24px_rgb(15_23_42_/_0.45)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                {t("payments.toReceive30")}
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-teal-700 dark:text-teal-300">
                <AnimatedNumber
                  value={sumOf(dueSoon, "income")}
                  format={formatMoney}
                />
              </p>
            </div>
          </div>

          <ul className="space-y-3">
            {orderedPayments.map((payment) => {
              const due = dueLabel(payment.nextDueDate);
              const isPaused = !payment.active;
              const isIncome = payment.direction === "income";
              const cardLabel = payment.card
                ? payment.card.last4
                  ? `${payment.card.name} · ${payment.card.last4}`
                  : payment.card.name
                : t("payments.noCardShort");
              return (
                <li
                  key={payment.id}
                  className={`rounded-2xl border bg-white/90 p-4 shadow-[0_14px_30px_-26px_rgb(15_23_42_/_0.4)] transition-colors hover:bg-white dark:bg-white/[0.03] dark:shadow-none dark:hover:bg-white/[0.05] ${
                    isPaused
                      ? "border-dashed border-slate-300/80 opacity-70 dark:border-white/15"
                      : "border-slate-300/90 hover:border-teal-500/40 dark:border-white/10"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          isIncome
                            ? "bg-teal-500/10 text-teal-600 dark:text-teal-300"
                            : "bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                        }`}
                      >
                        {isIncome ? (
                          <Banknote className="h-5 w-5" />
                        ) : (
                          <CreditCard className="h-5 w-5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-slate-900 dark:text-white">
                          {payment.name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <RefreshCw className="h-3 w-3" />
                            {t(`payments.frequencies.${payment.frequency}`)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{cardLabel}</span>
                          {isIncome && (
                            <span className="rounded-full bg-teal-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                              {t("payments.income")}
                            </span>
                          )}
                          {isPaused && (
                            <span className="rounded-full bg-slate-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                              {t("payments.paused")}
                            </span>
                          )}
                          {/* The automation could not charge the card: the
                          occurrence is still pending, so say why. */}
                          {payment.lastRun?.status === "failed" && (
                            <span className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                              {t("payments.autoFailed", {
                                date: formatDay(
                                  payment.lastRun.occurrenceDate,
                                ),
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <p
                        className={`text-base font-semibold ${
                          isIncome
                            ? "text-teal-700 dark:text-teal-300"
                            : "text-slate-900 dark:text-white"
                        }`}
                      >
                        {isIncome ? "+" : "−"}
                        <AnimatedNumber
                          value={payment.amount}
                          format={formatMoney}
                          duration={700}
                        />
                      </p>
                      <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDay(payment.nextDueDate)}
                      </div>
                      <p className={`text-xs font-medium ${due.tone}`}>
                        {due.text}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-200/70 pt-3 dark:border-white/[0.07]">
                    {!isPaused && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1"
                        onClick={() => handlePay(payment)}
                        disabled={payPayment.isPending}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {t("payments.markPaid")}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1"
                      onClick={() => handleToggleActive(payment)}
                      disabled={updatePayment.isPending}
                    >
                      {isPaused ? (
                        <Play className="h-3.5 w-3.5" />
                      ) : (
                        <Pause className="h-3.5 w-3.5" />
                      )}
                      {isPaused ? t("payments.resume") : t("payments.pause")}
                    </Button>
                    <button
                      type="button"
                      onClick={() => openEdit(payment)}
                      aria-label={t("payments.edit")}
                      className="shrink-0 rounded-full p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(payment)}
                      aria-label={t("payments.delete")}
                      className="shrink-0 rounded-full p-2 text-slate-500 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300/90 bg-white/90 px-6 py-14 text-center shadow-[0_14px_30px_-24px_rgb(15_23_42_/_0.45)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
          <Calendar className="h-10 w-10 text-teal-500" />
          <p className="text-base font-medium text-slate-900 dark:text-slate-100">
            {t("payments.empty")}
          </p>
          <p className="max-w-sm text-sm text-slate-500 dark:text-slate-400">
            {t("payments.emptyHint")}
          </p>
          <Button variant="primary" onClick={openNew} className="mt-2 gap-1">
            <Plus className="h-4 w-4" />
            {t("payments.add")}
          </Button>
        </div>
      )}

      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editing ? t("payments.edit") : t("payments.add")}
      >
        <PaymentForm
          key={editing?.id ?? "new"}
          payment={editing}
          onDone={() => setIsFormOpen(false)}
        />
      </Modal>

      <ConfirmModal
        isOpen={paymentToDelete !== null}
        onClose={() => setPaymentToDelete(null)}
        title={t("payments.deleteTitle")}
        description={
          paymentToDelete
            ? t("payments.deleteConfirm", { name: paymentToDelete.name })
            : ""
        }
        cancelLabel={t("payments.cancel")}
        confirmLabel={t("payments.delete")}
        isPending={deletePayment.isPending}
        onConfirm={async () => {
          if (!paymentToDelete) return;
          try {
            await deletePayment.mutateAsync(paymentToDelete.id);
            successToast(t("payments.deleted"), 3000, "payment-deleted");
            setPaymentToDelete(null);
          } catch {
            errorToast(t("payments.deleteError"), 3000, "payment-deleted");
          }
        }}
      />
    </div>
  );
}
