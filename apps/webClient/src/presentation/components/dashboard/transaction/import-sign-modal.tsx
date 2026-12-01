import type { PositiveSign } from "@infrastructure/transactionSpreadsheetImport";
import { Modal } from "@presentation/components/modal/modal";
import { Button } from "@presentation/components/ui/button";
import { useTranslation } from "react-i18next";

interface ImportSignModalProps {
  isOpen: boolean;
  onChoose: (sign: PositiveSign) => void;
  onClose: () => void;
}

/**
 * Asked only when the file cannot answer for itself: an uncategorised statement
 * with positive and negative rows and no type column. A bank statement puts
 * money coming in on the positive side, a card statement puts purchases there,
 * and the import writes whichever sign the user picks.
 */
export function ImportSignModal({
  isOpen,
  onChoose,
  onClose,
}: ImportSignModalProps) {
  const { t } = useTranslation();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("transactions.importSignTitle")}
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t("transactions.importSignDescription")}
        </p>
        <div className="flex flex-col gap-2">
          <Button variant="outline" onClick={() => onChoose("expense")}>
            {t("transactions.importSignExpense")}
          </Button>
          <Button variant="outline" onClick={() => onChoose("income")}>
            {t("transactions.importSignIncome")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
