import { Skeleton } from "@presentation/components/ui/skeleton";

export default function PaymentsLoading() {
  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Pending count, amount to pay and amount to receive: plain text cards */}
      <div className="card-grid grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-white/10 dark:bg-white/[0.03]"
          >
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="mt-1 h-7 w-20" />
          </div>
        ))}
      </div>

      <ul className="card-grid space-y-3">
        {[0, 1, 2].map((index) => (
          <li
            key={index}
            className="rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-white/10 dark:bg-white/[0.03]"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-start gap-3">
                <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
                <div className="min-w-0">
                  <Skeleton className="h-5 w-40 max-w-full" />
                  <Skeleton className="mt-2 h-3 w-52 max-w-full" />
                </div>
              </div>

              <div className="flex flex-col items-end gap-2">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-3 w-28" />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-200/70 pt-3 dark:border-white/[0.07]">
              <Skeleton className="h-8 w-24 rounded-md" />
              <Skeleton className="h-8 w-20 rounded-md" />
              <Skeleton className="h-8 w-8 rounded-full" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
