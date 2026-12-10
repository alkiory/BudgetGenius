import { Skeleton } from "@presentation/components/ui/skeleton";

export default function CardsLoading() {
  return (
    <div className="animate-in fade-in duration-500">
      <div className="grid gap-4 sm:grid-cols-2 xl:max-w-[70rem] xl:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="rounded-2xl border border-slate-200/80 bg-white/70 p-5 dark:border-white/10 dark:bg-white/[0.03]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <Skeleton className="h-2.5 w-14" />
                <Skeleton className="mt-2 h-5 w-32 max-w-full" />
              </div>
              <Skeleton className="h-6 w-6 shrink-0 rounded-full" />
            </div>

            <Skeleton className="mt-5 h-4 w-24" />

            <div className="mt-5 flex items-end justify-between gap-3">
              <div className="min-w-0 flex-1">
                <Skeleton className="h-2.5 w-12" />
                <Skeleton className="mt-2 h-6 w-24" />
              </div>
              <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <Skeleton className="h-8 w-8 rounded-full" />
              <Skeleton className="h-8 w-8 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
