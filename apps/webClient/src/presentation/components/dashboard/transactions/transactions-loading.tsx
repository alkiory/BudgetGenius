import { DataTableSkeleton } from "@presentation/components/ui/data-table-skeleton";
import { PageHeaderSkeleton } from "@presentation/components/ui/page-header";
import { Skeleton } from "@presentation/components/ui/skeleton";

export default function TransactionsLoading() {
  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <PageHeaderSkeleton />

      {/* Title + count on the left, import/export/filter/add actions on the right */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-8" />
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          <Skeleton className="h-10 w-full rounded-md sm:w-44" />
          <Skeleton className="h-10 w-full rounded-md sm:w-40" />
          <Skeleton className="h-10 w-full rounded-md sm:w-24" />
          <Skeleton className="h-10 w-full rounded-md sm:w-24" />
          <Skeleton className="h-10 w-full rounded-md sm:w-40" />
        </div>
      </div>

      <DataTableSkeleton
        columns={[
          { width: "w-24", isCheckbox: true },
          { width: "w-24" },
          { width: "w-32" },
          { width: "w-24" },
          { width: "w-16", isBadge: true },
          { width: "w-20" },
        ]}
        rows={6}
      />
    </div>
  );
}
