import { DataTableSkeleton } from "@presentation/components/ui/data-table-skeleton";
import { PageHeaderSkeleton } from "@presentation/components/ui/page-header";
import { Skeleton } from "@presentation/components/ui/skeleton";
import { StatCardSkeleton } from "@presentation/components/ui/skeletons/stat-card-skeleton";

export default function IncomeLoading() {
  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <PageHeaderSkeleton />

      {/* Total, primary category and average income cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 md:gap-4">
        {[0, 1, 2].map((index) => (
          <StatCardSkeleton
            key={index}
            lines={3}
            iconSize="md"
            valueWidth="w-28"
          />
        ))}
      </div>

      <div className="px-2 md:px-0">
        {/* Filter + add transaction actions */}
        <div className="mb-4 flex items-center justify-end">
          <div className="flex gap-2">
            <Skeleton className="h-9 w-24 rounded-md sm:h-10 sm:w-28" />
            <Skeleton className="h-9 w-36 rounded-md sm:h-10 sm:w-44" />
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
    </div>
  );
}
