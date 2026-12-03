import type { FeatureKey } from "@presentation/utils/featureSeen";
import type { ReactNode } from "react";
import { NewFeatureBadge } from "./new-feature-badge";
import { Skeleton } from "./skeleton";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  featureKey?: FeatureKey;
  children?: ReactNode;
}

export function PageHeader({
  title,
  description,
  featureKey,
  children,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="break-words text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h1>
          {featureKey && (
            <NewFeatureBadge featureKey={featureKey} initialOnly />
          )}
        </div>
        {description && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {description}
          </p>
        )}
      </div>
      {children && (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      )}
    </div>
  );
}

export function PageHeaderSkeleton() {
  return (
    <div>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="mt-2 h-4 w-64" />
    </div>
  );
}
