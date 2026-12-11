import { cn } from "@/lib/utils";

export type StatusLevel = "healthy" | "warning" | "critical" | "unknown";

const statusConfig: Record<
  StatusLevel,
  { label: string; dotClass: string; textClass: string; pillClass: string }
> = {
  healthy: {
    label: "Healthy",
    dotClass: "bg-chart-1",
    textClass: "text-chart-1",
    pillClass: "bg-chart-1/10 ring-chart-1/20",
  },
  warning: {
    label: "Warning",
    dotClass: "bg-chart-4",
    textClass: "text-chart-4",
    pillClass: "bg-chart-4/10 ring-chart-4/20",
  },
  critical: {
    label: "Critical",
    dotClass: "bg-chart-5",
    textClass: "text-chart-5",
    pillClass: "bg-chart-5/10 ring-chart-5/25",
  },
  unknown: {
    label: "Unknown",
    dotClass: "bg-muted-foreground/60",
    textClass: "text-muted-foreground",
    pillClass: "bg-muted ring-border",
  },
};

type StatusIndicatorProps = {
  status: StatusLevel;
  label?: string;
  showLabel?: boolean;
  /** "pill" renders a tinted rounded badge with a glowing dot. */
  variant?: "plain" | "pill";
  className?: string;
};

export function StatusIndicator({
  status,
  label,
  showLabel = true,
  variant = "plain",
  className,
}: StatusIndicatorProps) {
  const config = statusConfig[status];
  const displayLabel = label ?? config.label;
  const pill = variant === "pill";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2",
        pill && cn("rounded-full px-3 py-1 ring-1", config.pillClass),
        className
      )}
    >
      <span className="relative flex size-2 shrink-0" aria-hidden>
        {pill && status !== "unknown" && (
          <span
            className={cn(
              "absolute inline-flex size-full animate-ping rounded-full opacity-50",
              config.dotClass
            )}
          />
        )}
        <span className={cn("relative size-2 rounded-full", config.dotClass)} />
      </span>
      {showLabel && (
        <span
          className={cn(
            pill ? "text-xs font-medium" : "text-sm font-medium",
            config.textClass
          )}
        >
          {displayLabel}
        </span>
      )}
    </span>
  );
}
