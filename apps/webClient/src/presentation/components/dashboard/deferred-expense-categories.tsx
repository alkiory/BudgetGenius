import type { ExpenseBreakdown } from "@domain/dashboard/dashboard.entity";
import type { Currency } from "@presentation/utils/currencyService";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

// recharts is ~115 KB gzipped. The dashboard is the only eager route that
// imports it, so the chart is split out and mounted when it is about to be
// seen instead of downloading with the first screen.
const ExpenseCategories = lazy(() =>
  import("./expense-categories").then((module) => ({
    default: module.ExpenseCategories,
  })),
);

interface Props {
  total: string;
  byCategory: ExpenseBreakdown["byCategory"];
  largest: ExpenseBreakdown["largest"];
  currency: Currency;
  timezone: string;
  period: string;
}

/** Keeps the card's footprint so the lazy chart does not shift the page. */
function ChartSkeleton() {
  return (
    <div className="card-grid glass-panel rounded-xl p-6">
      <div className="mb-4 h-6 w-52 animate-pulse rounded-md bg-slate-200/70 dark:bg-white/5" />
      <div className="h-64 animate-pulse rounded-xl bg-slate-200/60 dark:bg-white/5" />
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="h-16 animate-pulse rounded-xl bg-slate-200/50 dark:bg-white/5" />
        <div className="h-16 animate-pulse rounded-xl bg-slate-200/50 dark:bg-white/5" />
      </div>
    </div>
  );
}

export function DeferredExpenseCategories(props: Props) {
  const anchor = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = anchor.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      // Starts fetching slightly before it scrolls in, so the chart is ready
      // by the time it is actually on screen.
      { rootMargin: "200px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={anchor}>
      {visible ? (
        <Suspense fallback={<ChartSkeleton />}>
          <ExpenseCategories {...props} />
        </Suspense>
      ) : (
        <ChartSkeleton />
      )}
    </div>
  );
}
