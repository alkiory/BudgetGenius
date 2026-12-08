import { Skeleton } from "@presentation/components/ui/skeleton";
import { CardSkeleton } from "@presentation/components/ui/skeletons/card-skeleton";

export default function FamilyLoading() {
  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Family header: photo, name and seat count */}
      <div className="glass-panel rounded-xl p-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-16 w-16 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-6 w-44 max-w-full" />
            <Skeleton className="mt-2 h-4 w-56 max-w-full" />
          </div>
        </div>
        <Skeleton className="mt-5 h-4 w-full max-w-md" />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Member list */}
        <CardSkeleton hasTitle titleWidth="w-32">
          <div className="space-y-3">
            {[0, 1].map((index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 p-3 dark:border-white/[0.07]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                  <div>
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="mt-1 h-3 w-20" />
                  </div>
                </div>
                <Skeleton className="h-5 w-24 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        </CardSkeleton>

        {/* Sharing and invite cards */}
        <div className="space-y-6">
          <CardSkeleton hasTitle titleWidth="w-36">
            <div className="space-y-4">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-9 w-full rounded-full" />
            </div>
          </CardSkeleton>
          <CardSkeleton hasTitle titleWidth="w-28">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-3/4" />
            <Skeleton className="mt-4 h-9 w-32 rounded-md" />
          </CardSkeleton>
        </div>
      </div>
    </div>
  );
}
