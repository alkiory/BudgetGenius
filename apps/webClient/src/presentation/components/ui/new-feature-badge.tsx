import {
  hasVisibleUnseenFeature,
  type FeatureKey,
  useFeatureUnseen,
} from "@presentation/utils/featureSeen";
import type { ReactNode } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

interface NewFeatureBadgeProps {
  featureKey: FeatureKey;
  children?: ReactNode;
  className?: string;
  /**
   * Keep the badge mounted with the unseen state captured on first render.
   * A page header uses this so it stays visible while the page marks the
   * feature as seen; navigation badges stay fully reactive.
   */
  initialOnly?: boolean;
}

export function NewFeatureBadge({
  featureKey,
  children,
  className = "",
  initialOnly = false,
}: NewFeatureBadgeProps) {
  const { t } = useTranslation();
  const liveUnseen = useFeatureUnseen(featureKey);
  const [initialUnseen] = useState(() => hasVisibleUnseenFeature(featureKey));
  const unseen = initialOnly ? initialUnseen : liveUnseen;

  if (!unseen) return null;

  return (
    <span
      className={`shrink-0 rounded-full border border-teal-400/40 bg-teal-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-teal-700 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300 dark:text-teal-300 ${className}`}
    >
      {children ?? t("common.newFeature")}
    </span>
  );
}
