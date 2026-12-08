import type { ExportFormat } from "@domain/dashboard/reports/reports.repository";
import { BrandDots } from "@presentation/components/loader";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@presentation/components/ui/dropdown-menu";
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
} from "@presentation/components/ui/animated-icons";
import { useTranslation } from "react-i18next";

/**
 * The PDF / Excel dropdown used by every export surface (reports and
 * transactions). It only renders the menu and reports the chosen format; the
 * page decides what to download and where the file comes from.
 *
 * `isExporting` is the format currently being generated (or `null`), so the
 * trigger can show a spinner and both options stay disabled meanwhile.
 */
export function ExportMenu({
  isExporting,
  onExport,
  disabled = false,
}: {
  isExporting: ExportFormat | null;
  onExport: (format: ExportFormat) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const busy = isExporting !== null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled || busy}
        className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white/70 px-3 py-2 text-sm font-medium text-slate-600 backdrop-blur transition hover:border-teal-400/40 hover:bg-teal-500/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-teal-400/10 sm:w-auto sm:justify-start"
      >
        {busy ? <BrandDots size="sm" /> : <Download className="h-4 w-4" />}
        {t("common.export")}
        <ChevronDown
          className="ml-1 h-3 w-3 opacity-70"
          aria-hidden="true"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-48">
        <DropdownMenuItem
          onClick={() => onExport("pdf")}
          disabled={busy}
          className="flex items-center gap-2"
        >
          <FileText className="h-4 w-4 text-rose-500" />
          <span>{t("common.exportPdf")}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => onExport("excel")}
          disabled={busy}
          className="flex items-center gap-2"
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
          <span>{t("common.exportExcel")}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
