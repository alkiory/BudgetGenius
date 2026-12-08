import { DollarSign, Sparkles } from "@presentation/components/ui/animated-icons";

interface LogoProps {
  size?: "sm" | "md" | "lg" | "xl";
  variant?: "default" | "minimal";
  className?: string;
}
export function Logo({
  size = "md",
  variant = "default",
  className = "",
}: LogoProps) {
  // Size mappings
  const sizeClasses = {
    sm: "h-8",
    md: "h-10",
    lg: "h-12",
    xl: "h-16",
  };

  // Text size mappings
  const textSizeClasses = {
    sm: "text-lg",
    md: "text-xl",
    lg: "text-2xl",
    xl: "text-3xl",
  };

  // Icon size mappings
  const iconSizeClasses = {
    sm: "h-5 w-5",
    md: "h-6 w-6",
    lg: "h-7 w-7",
    xl: "h-8 w-8",
  };

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {/* Square by construction: the mark used to be a shrinkable flex item
          sized only by its padding, so a tight header squashed it into an
          ellipse. `aspect-square` + an explicit height keep it circular. */}
      <div
        className={`relative aspect-square shrink-0 ${sizeClasses[size]}`}
      >
        <div className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-teal-300 via-teal-400 to-cyan-500 shadow-[0_0_24px_-6px_rgb(45_212_191_/_0.85)]">
          <DollarSign
            className={`${iconSizeClasses[size]} text-slate-950`}
            strokeWidth={2.5}
          />
        </div>
        <div className="absolute -right-1 -top-1">
          <Sparkles className="h-4 w-4 text-amber-400" />
        </div>
      </div>

      {variant === "default" && (
        <div className="flex flex-col">
          <span
            className={`font-bold leading-none tracking-tight dark:text-white ${textSizeClasses[size]}`}
          >
            My <span className="text-gradient-teal">Kinyuu</span>
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            AI-Powered Finance
          </span>
        </div>
      )}
    </div>
  );
}
