import { useUserSettings } from "@adapters/hooks/useUserSettings";
import {
  useCards,
  useCreateCard,
  useDeleteCard,
  useUpdateCard,
} from "@adapters/query/cards";
import {
  CARD_COLORS,
  cardGradient,
  availableCredit,
  Card,
  CardColor,
  CardType,
  hasReachedCardLimit,
  isCardLimitReachedError,
} from "@domain/cards/card.entity";
import { CardInput } from "@domain/cards/card.repository";
import CardsLoading from "@presentation/components/cards/cards-loading";
import { ConfirmModal } from "@presentation/components/modal/confirm-modal";
import { Modal } from "@presentation/components/modal/modal";
import {
  CreditCard,
  Pencil,
  Plus,
  Trash2,
  Wallet,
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
import { FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";

const parseAmount = (value: string): number => {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
};

interface CardFormProps {
  card?: Card | null;
  onDone: () => void;
}

function CardForm({ card, onDone }: CardFormProps) {
  const { t } = useTranslation();
  const createCard = useCreateCard();
  const updateCard = useUpdateCard();

  const [name, setName] = useState(card?.name ?? "");
  const [type, setType] = useState<CardType>(card?.type ?? "debit");
  const [color, setColor] = useState<string | null>(card?.color ?? null);
  const [last4, setLast4] = useState(card?.last4 ?? "");
  const [balance, setBalance] = useState(card ? String(card.balance) : "0");
  const [creditLimit, setCreditLimit] = useState(
    card?.creditLimit != null ? String(card.creditLimit) : "",
  );

  const isSaving = createCard.isPending || updateCard.isPending;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;

    const payload: CardInput = {
      name: trimmedName,
      type,
      last4: last4.trim() ? last4.trim() : null,
      balance: parseAmount(balance),
      creditLimit: type === "credit" ? parseAmount(creditLimit || "0") : null,
      color: color ?? null,
    };

    try {
      if (card) {
        await updateCard.mutateAsync({ id: card.id, card: payload });
        successToast(t("cards.updated"), 3000, "card-saved");
      } else {
        await createCard.mutateAsync(payload);
        successToast(t("cards.created"), 3000, "card-saved");
      }
      onDone();
    } catch (error) {
      errorToast(
        t(
          isCardLimitReachedError(error)
            ? "cards.limitReached"
            : "cards.saveError",
        ),
        3000,
        "card-saved",
      );
    }
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <div className="space-y-2">
        <Label htmlFor="card-name">{t("cards.name")}</Label>
        <Input
          id="card-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("cards.namePlaceholder")}
          maxLength={80}
          required
        />
      </div>

      <Select
        label={t("cards.type")}
        value={type}
        onChange={(value) => setType(value as CardType)}
        options={[
          { value: "debit", label: t("cards.debit") },
          { value: "credit", label: t("cards.credit") },
        ]}
      />

      <Select
        label={t("cards.color")}
        value={color ?? ""}
        onChange={(value) => setColor(value ? (value as CardColor) : null)}
        options={[
          { value: "", label: t("cards.colorAuto") },
          ...CARD_COLORS.map((option) => ({
            value: option,
            label: t(`cards.color${option[0].toUpperCase()}${option.slice(1)}`),
          })),
        ]}
      />

      <div className="space-y-2">
        <Label htmlFor="card-last4">{t("cards.last4")}</Label>
        <Input
          id="card-last4"
          value={last4}
          onChange={(event) =>
            setLast4(event.target.value.replace(/\D/g, "").slice(0, 4))
          }
          placeholder={t("cards.last4Placeholder")}
          inputMode="numeric"
          maxLength={4}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="card-balance">{t("cards.balance")}</Label>
        <Input
          id="card-balance"
          value={balance}
          onChange={(event) => setBalance(event.target.value)}
          inputMode="decimal"
          placeholder="0.00"
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("cards.balanceHint")}
        </p>
      </div>

      {type === "credit" && (
        <div className="space-y-2">
          <Label htmlFor="card-limit">{t("cards.creditLimit")}</Label>
          <Input
            id="card-limit"
            value={creditLimit}
            onChange={(event) => setCreditLimit(event.target.value)}
            inputMode="decimal"
            placeholder="0.00"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t("cards.creditLimitHint")}
          </p>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {t("cards.cancel")}
        </Button>
        <Button type="submit" variant="primary" disabled={isSaving}>
          {isSaving ? t("cards.saving") : t("cards.save")}
        </Button>
      </div>
    </form>
  );
}

export function CardsPanel() {
  const { t } = useTranslation();
  useMarkFeatureSeen("cards");
  const settings = useUserSettings();
  const currency = (settings?.currency || "EUR") as Currency;

  const { data: cards, isLoading } = useCards();
  const deleteCard = useDeleteCard();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editing, setEditing] = useState<Card | null>(null);
  const [cardToDelete, setCardToDelete] = useState<Card | null>(null);
  const limitReached = hasReachedCardLimit(cards);

  const formatMoney = (value: number) =>
    currencyService.formatCurrency(value, currency, false).formatted;

  const openNew = () => {
    if (limitReached) return;
    setEditing(null);
    setIsFormOpen(true);
  };

  const openEdit = (card: Card) => {
    setEditing(card);
    setIsFormOpen(true);
  };

  const handleDelete = (card: Card) => {
    setCardToDelete(card);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("cards.title")}
        description={t("cards.description")}
        featureKey="cards"
      >
        <div className="flex flex-col items-end gap-1.5">
          <Button
            variant="primary"
            onClick={openNew}
            className="gap-1"
            disabled={limitReached}
            title={limitReached ? t("cards.limitReached") : undefined}
            aria-describedby={limitReached ? "cards-limit-reached" : undefined}
          >
            <Plus className="h-4 w-4" />
            {t("cards.addCard")}
          </Button>
          {limitReached && (
            <p
              id="cards-limit-reached"
              className="max-w-xs text-right text-xs text-amber-600 dark:text-amber-300"
            >
              {t("cards.limitReached")}
            </p>
          )}
        </div>
      </PageHeader>

      {isLoading ? (
        <CardsLoading />
      ) : cards && cards.length > 0 ? (
        <div className="card-grid grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => (
            <article
              key={card.id}
              className={`relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br ${cardGradient(
                card,
              )} p-5 text-white shadow-[0_24px_60px_-32px_rgb(0_0_0_/_0.95)]`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">
                    {card.type === "credit"
                      ? t("cards.credit")
                      : t("cards.debit")}
                  </p>
                  <h2 className="mt-1 truncate text-lg font-semibold">
                    {card.name}
                  </h2>
                </div>
                <CreditCard className="h-6 w-6 shrink-0 text-white/80" />
              </div>

              <p className="mt-4 font-mono text-sm tracking-[0.2em] text-white/80">
                •••• {card.last4 || "••••"}
              </p>

              <div className="mt-5 flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-white/60">
                    {t("cards.balance")}
                  </p>
                  <p className="text-xl font-semibold tabular-nums">
                    <AnimatedNumber value={card.balance} format={formatMoney} />
                  </p>
                </div>
                {card.type === "credit" && (
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-[0.14em] text-white/60">
                      {t("cards.available")}
                    </p>
                    <p className="text-sm font-medium tabular-nums text-white/90">
                      <AnimatedNumber
                        value={availableCredit(card)}
                        format={formatMoney}
                        duration={700}
                      />
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-5 flex justify-end gap-1">
                <button
                  type="button"
                  onClick={() => openEdit(card)}
                  aria-label={t("cards.editCard")}
                  className="shrink-0 rounded-full p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(card)}
                  aria-label={t("cards.deleteCard")}
                  className="shrink-0 rounded-full p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-200/90 bg-white/70 px-6 py-14 text-center dark:border-white/10 dark:bg-white/[0.03]">
          <Wallet className="h-10 w-10 text-teal-500" />
          <p className="text-base font-medium text-slate-900 dark:text-slate-100">
            {t("cards.empty")}
          </p>
          <p className="max-w-sm text-sm text-slate-500 dark:text-slate-400">
            {t("cards.emptyHint")}
          </p>
          <Button variant="primary" onClick={openNew} className="mt-2 gap-1">
            <Plus className="h-4 w-4" />
            {t("cards.addCard")}
          </Button>
        </div>
      )}

      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editing ? t("cards.editCard") : t("cards.addCard")}
      >
        <CardForm
          key={editing?.id ?? "new"}
          card={editing}
          onDone={() => setIsFormOpen(false)}
        />
      </Modal>

      <ConfirmModal
        isOpen={cardToDelete !== null}
        onClose={() => setCardToDelete(null)}
        title={t("cards.deleteTitle")}
        description={
          cardToDelete
            ? t("cards.deleteConfirm", { name: cardToDelete.name })
            : ""
        }
        cancelLabel={t("cards.cancel")}
        confirmLabel={t("cards.delete")}
        isPending={deleteCard.isPending}
        onConfirm={async () => {
          if (!cardToDelete) return;
          try {
            await deleteCard.mutateAsync(cardToDelete.id);
            successToast(t("cards.deleted"), 3000, "card-deleted");
            setCardToDelete(null);
          } catch {
            errorToast(t("cards.deleteError"), 3000, "card-deleted");
          }
        }}
      />
    </div>
  );
}
