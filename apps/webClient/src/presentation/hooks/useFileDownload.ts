import { downloadBlob } from "@infrastructure/downloadService";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";

/**
 * Downloads an exported file and reports the outcome, on web and inside the
 * Android app. Shared by every export surface so the save path and its toasts
 * (including the native share sheet) stay identical.
 *
 * Errors are left to the caller: each page knows how to name what failed.
 */
export function useFileDownload() {
  const { t } = useTranslation();

  return async (blob: Blob, filename: string) => {
    const result = await downloadBlob(blob, filename, {
      dialogTitle: t("common.exportNativeDialogTitle"),
      dialogSubtitle: t("common.exportNativeDialogSubtitle"),
    });
    toast.success(
      result.uri ? t("common.exportSavedNative") : t("common.exportSuccess"),
    );
  };
}
