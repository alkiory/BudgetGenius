import { RootState } from "@adapters/store/rootStore";
import { useEffect, type ReactNode } from "react";
import { useSelector } from "react-redux";
import { switchLanguage, detectBrowserLocale } from "./i18n";

interface LocaleProviderProps {
  children: ReactNode;
}

export function LocaleProvider({ children }: LocaleProviderProps) {
  const locale = useSelector(
    (state: RootState) => state.userSettings.settings.locale,
  );

  useEffect(() => {
    // `switchLanguage` fetches the target catalogue when it is not the one
    // that shipped with the entry, so it is async from here.
    void switchLanguage(locale ?? detectBrowserLocale());
  }, [locale]);

  return <>{children}</>;
}
