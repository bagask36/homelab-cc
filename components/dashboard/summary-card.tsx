import type { LucideIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type SummaryTone = "teal" | "indigo" | "sky" | "amber" | "rose" | "neutral";

const toneClasses: Record<SummaryTone, { icon: string; bar: string }> = {
  teal: { icon: "bg-chart-1/12 text-chart-1", bar: "bg-chart-1" },
  indigo: { icon: "bg-chart-2/15 text-chart-2", bar: "bg-chart-2" },
  sky: { icon: "bg-chart-3/12 text-chart-3", bar: "bg-chart-3" },
  amber: { icon: "bg-chart-4/12 text-chart-4", bar: "bg-chart-4" },
  rose: { icon: "bg-chart-5/12 text-chart-5", bar: "bg-chart-5" },
  neutral: { icon: "bg-muted text-muted-foreground", bar: "bg-muted-foreground" },
};

type SummaryCardProps = {
  title: string;
  value: string;
  subtitle?: string;
  icon: LucideIcon;
  /** Accent color of the icon chip and progress bar. */
  tone?: SummaryTone;
  /** 0–100; shows a progress bar that turns amber/rose near the limit. */
  percent?: number;
  /** Turn the bar amber/rose as `percent` nears 100 (off for "higher is better"). */
  warnWhenHigh?: boolean;
  className?: string;
};

function toneForPercent(percent: number, base: SummaryTone): SummaryTone {
  if (percent >= 95) return "rose";
  if (percent >= 85) return "amber";
  return base;
}

export function SummaryCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = "neutral",
  percent,
  warnWhenHigh = true,
  className,
}: SummaryCardProps) {
  const hasPercent = typeof percent === "number" && Number.isFinite(percent);
  const effectiveTone =
    hasPercent && warnWhenHigh ? toneForPercent(percent, tone) : tone;
  const classes = toneClasses[effectiveTone];

  return (
    <Card className={cn("gap-3 px-5 py-4", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium text-muted-foreground">{title}</p>
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg",
            classes.icon
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p className="font-heading text-[28px] leading-none font-semibold tracking-tight tabular-nums">
        {value}
      </p>
      {hasPercent && (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={`${title} usage`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
        >
          <div
            className={cn("h-full rounded-full transition-[width] duration-500", classes.bar)}
            style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
          />
        </div>
      )}
      {subtitle && (
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      )}
    </Card>
  );
}
