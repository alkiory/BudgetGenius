import { Skeleton } from "@presentation/components/ui/skeleton";

interface CatalogLoadingProps {
  /** Detail pages use a wider container than the catalog index. */
  detailed?: boolean;
}

export default function CatalogLoading({
  detailed = false,
}: CatalogLoadingProps) {
  return (
    <div
      className={`mx-auto w-full space-y-5 animate-in fade-in duration-500 ${
        detailed ? "max-w-5xl" : "max-w-4xl"
      }`}
    >
      {detailed && <Skeleton className="h-4 w-28" />}

      <div className="glass-panel rounded-xl p-5">
        <div className="flex items-start gap-4">
          <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-6 w-52 max-w-full" />
            <Skeleton className="mt-2 h-4 w-full max-w-xl" />
            {detailed && <Skeleton className="mt-2 h-4 w-4/5 max-w-lg" />}
          </div>
        </div>
      </div>

      {[0, 1, 2].map((index) => (
        <div key={index} className="glass-panel rounded-xl p-5">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-6" />
          </div>
          <div className="mt-3 space-y-2">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="flex items-center gap-3 border-t border-slate-200/70 py-2.5 first:border-t-0 dark:border-white/[0.06]"
              >
                <Skeleton className="h-4 w-4 shrink-0 rounded" />
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-4 w-40 max-w-full" />
                  <Skeleton className="mt-1 h-3 w-24" />
                </div>
                <Skeleton className="h-4 w-12 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
