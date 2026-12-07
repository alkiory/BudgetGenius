import i18n from "@infrastructure/i18n/i18n";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from "@presentation/components/ui/animated-icons";
import toast from "react-hot-toast";

interface CustomToastProps {
  message: string;
  type?: "warning" | "info" | "error" | "success";
  duration?: number;
  id?: string;
}

const TONES = {
  warning: {
    chip: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
    icon: AlertTriangle,
  },
  info: {
    chip: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-300",
    icon: Info,
  },
  error: {
    chip: "bg-rose-500/15 text-rose-600 dark:text-rose-300",
    icon: XCircle,
  },
  success: {
    chip: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
    icon: CheckCircle2,
  },
} as const;

/**
 * Notifications use the same glass surface as the cards, so they sit on the
 * navy/aurora shell and on the light theme instead of reading as a flat
 * colored box. Only the icon chip carries the tone; the message stays in the
 * theme's body color so it keeps its contrast.
 */
const customToast = ({
  message,
  type = "info",
  duration = 5000,
  id,
}: CustomToastProps) => {
  const tone = TONES[type];
  const Icon = tone.icon;
  const isUrgent = type === "error" || type === "warning";

  return toast.custom(
    (t) => (
      <div
        role={isUrgent ? "alert" : "status"}
        aria-live={isUrgent ? "assertive" : "polite"}
        aria-atomic="true"
        className={`glass-panel pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl p-3.5 ${
          t.visible
            ? "animate-in fade-in slide-in-from-top-2 zoom-in-95 duration-200"
            : "animate-out fade-out zoom-out-95 duration-150"
        }`}
      >
        <span
          className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl ${tone.chip}`}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" />
        </span>
        <p className="min-w-0 flex-1 self-center text-sm leading-snug text-slate-700 dark:text-slate-200">
          {message}
        </p>
        <button
          type="button"
          onClick={() => toast.dismiss(t.id)}
          className="-mr-1 grid h-[38px] w-[38px] shrink-0 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/[0.04] hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 dark:text-slate-500 dark:hover:bg-white/[0.06] dark:hover:text-slate-300"
          aria-label={i18n.t("common.close")}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    ),
    { duration, id },
  );
};

export const warningToast = (message: string, duration?: number, id?: string) =>
  customToast({ message, type: "warning", duration, id });

export const infoToast = (message: string, duration?: number, id?: string) =>
  customToast({ message, type: "info", duration, id });

export const errorToast = (message: string, duration?: number, id?: string) =>
  customToast({ message, type: "error", duration, id });

export const successToast = (message: string, duration?: number, id?: string) =>
  customToast({ message, type: "success", duration, id });
