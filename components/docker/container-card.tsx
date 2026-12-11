"use client";

import { ContainerControls } from "@/components/docker/container-controls";
import { StatusIndicator } from "@/components/shared/status-indicator";
import {
  getContainerStatusLabel,
  getContainerStatusLevel,
} from "@/lib/docker/format";
import { formatBytesCompact, formatPercent } from "@/lib/monitoring/format";
import { cn } from "@/lib/utils";
import type { ContainerMetrics } from "@/types/docker";

type ContainerCardProps = {
  container: ContainerMetrics;
  onActionComplete?: () => void;
};

export function ContainerCard({
  container,
  onActionComplete,
}: ContainerCardProps) {
  const level = getContainerStatusLevel(container.state, container.health);
  const memoryPercent =
    container.memoryUsage !== null && container.memoryLimit
      ? (container.memoryUsage / container.memoryLimit) * 100
      : null;

  return (
    <article
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-border bg-background/40 p-4 transition-colors hover:border-foreground/15",
        level === "critical" && "border-chart-5/30"
      )}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold">{container.name}</h3>
          <p
            className="truncate font-mono text-xs text-muted-foreground"
            title={container.image}
          >
            {container.image}
          </p>
        </div>
        <StatusIndicator
          status={level}
          label={getContainerStatusLabel(container.state, container.health)}
          variant="pill"
          className="shrink-0"
        />
      </header>

      <dl className="grid grid-cols-2 gap-3 text-xs">
        <Meter
          label="CPU"
          value={
            container.cpuPercent !== null
              ? formatPercent(container.cpuPercent)
              : "—"
          }
          percent={container.cpuPercent}
          barClass="bg-chart-1"
        />
        <Meter
          label="Memory"
          value={
            container.memoryUsage !== null
              ? formatBytesCompact(container.memoryUsage)
              : "—"
          }
          percent={memoryPercent}
          barClass="bg-chart-2"
        />
        <div>
          <dt className="text-muted-foreground">Network</dt>
          <dd className="font-mono">
            {container.networkRx !== null && container.networkTx !== null
              ? `↓ ${formatBytesCompact(container.networkRx)} · ↑ ${formatBytesCompact(container.networkTx)}`
              : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Restarts</dt>
          <dd className="font-mono">{container.restartCount}</dd>
        </div>
      </dl>

      <footer className="flex items-center justify-between gap-2 border-t border-border pt-3">
        <span className="truncate font-mono text-[11px] text-muted-foreground">
          {container.id}
        </span>
        <ContainerControls
          container={container}
          onActionComplete={onActionComplete}
        />
      </footer>
    </article>
  );
}

function Meter({
  label,
  value,
  percent,
  barClass,
}: {
  label: string;
  value: string;
  percent: number | null;
  barClass: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="font-mono">{value}</dd>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn("h-full rounded-full", barClass)}
          style={{
            width: `${percent === null ? 0 : Math.min(100, Math.max(0, percent))}%`,
          }}
        />
      </div>
    </div>
  );
}
