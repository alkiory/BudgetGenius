import { Modal } from "@presentation/components/modal/modal";
import { Button } from "@presentation/components/ui/button";
import { useState } from "react";
import { useTranslation } from "react-i18next";

interface FamilyCurrencyNoticeProps {
  familyId: number;
  familyName: string;
  ownerCurrency: string;
  callerCurrency: string;
}

/**
 * One message per family and currency pair per browser session. It is not a
 * permanent choice: a later session shows it again, and the text stays
 * available in the family page.
 */
export function FamilyCurrencyNotice({
  familyId,
  familyName,
  ownerCurrency,
  callerCurrency,
}: FamilyCurrencyNoticeProps) {
  const { t } = useTranslation();
  const storageKey = `mykinyuu.family-currency:${familyId}:${ownerCurrency}:${callerCurrency}`;
  const [isOpen, setIsOpen] = useState(() => {
    try {
      return sessionStorage.getItem(storageKey) !== "1";
    } catch {
      return true;
    }
  });

  const close = () => {
    try {
      sessionStorage.setItem(storageKey, "1");
    } catch {
      // Private mode can reject storage; the modal still closes for this view.
    }
    setIsOpen(false);
  };

  return (
    <Modal isOpen={isOpen} onClose={close} title={t("family.currencyTitle")}>
      <div className="space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        <p>
          {t("family.currencyBody", {
            family: familyName,
            ownerCurrency,
            callerCurrency,
          })}
        </p>
        <p>{t("family.currencyConversion")}</p>
        <p>
          {t("family.currencySource")}{" "}
          <a
            href="https://www.exchangerate-api.com/"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-teal-600 underline decoration-teal-500/40 underline-offset-2 hover:text-teal-500 dark:text-teal-300 dark:hover:text-teal-200"
          >
            ExchangeRate-API
          </a>
          .
        </p>
      </div>
      <div className="mt-6 flex justify-end">
        <Button onClick={close}>{t("family.currencyUnderstood")}</Button>
      </div>
    </Modal>
  );
}
