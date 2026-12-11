"use client";

import { useMemo, useState } from "react";

import { AuditLogPanel } from "@/components/docker/audit-log-panel";
import { ContainerControls } from "@/components/docker/container-controls";
import { DashboardPanel } from "@/components/dashboard/panel";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { useRefreshAuditLogs } from "@/hooks/useAuditLogs";
import { useDocker } from "@/hooks/useDocker";
import {
  formatBytesCompact,
  formatPercent,
  formatTimestamp,
} from "@/lib/monitoring/format";
import {
  getContainerStatusLabel,
  getContainerStatusLevel,
} from "@/lib/docker/format";
import {
  LayoutGridIcon,
  ListIcon,
  PackageIcon,
  PlayIcon,
  SearchIcon,
  SquareIcon,
  TriangleAlertIcon,
} from "lucide-react";

import { ContainerCard } from "@/components/docker/container-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ContainerMetrics } from "@/types/docker";

type ContainerFilter = "all" | "running" | "stopped" | "unhealthy";

const FILTERS: { value: ContainerFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "running", label: "Running" },
  { value: "stopped", label: "Stopped" },
  { value: "unhealthy", label: "Unhealthy" },
];

function matchesFilter(container: ContainerMetrics, filter: ContainerFilter) {
  switch (filter) {
    case "all":
      return true;
    case "running":
      return container.state === "running";
    case "stopped":
      return container.state !== "running" && container.state !== "restarting";
    case "unhealthy":
      return container.health === "unhealthy";
  }
}

export function ContainersOverview() {
  const { data, error, isLoading, mutate } = useDocker();
  const refreshAuditLogs = useRefreshAuditLogs();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ContainerFilter>("all");
  const [view, setView] = useState<"cards" | "table">("cards");

  const allContainers = useMemo(
    () => data?.containers ?? [],
    [data?.containers]
  );
  const counts = useMemo(() => {
    const result: Record<ContainerFilter, number> = {
      all: allContainers.length,
      running: 0,
      stopped: 0,
      unhealthy: 0,
    };
    for (const container of allContainers) {
      if (matchesFilter(container, "running")) result.running += 1;
      if (matchesFilter(container, "stopped")) result.stopped += 1;
      if (matchesFilter(container, "unhealthy")) result.unhealthy += 1;
    }
    return result;
  }, [allContainers]);
  const containers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return allContainers.filter(
      (container) =>
        matchesFilter(container, filter) &&
        (!needle ||
          container.name.toLowerCase().includes(needle) ||
          container.image.toLowerCase().includes(needle))
    );
  }, [allContainers, filter, query]);

  function handleActionComplete() {
    void mutate();
    void refreshAuditLogs();
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Containers</h2>
        <p className="text-sm text-muted-foreground">
          Docker containers, status, resource usage, and controls
        </p>
      </div>

      {error && !data && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Docker unavailable. {error.message}
          <p className="mt-2 text-xs text-destructive/80">
            Mount <code className="font-mono">/var/run/docker.sock</code> in
            Docker Compose to enable monitoring.
          </p>
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Running"
          tone="teal"
          value={
            isLoading && !data ? "…" : String(data?.summary?.running ?? "—")
          }
          subtitle={`Total ${data?.summary?.total ?? "—"} containers`}
          icon={PlayIcon}
        />
        <SummaryCard
          title="Stopped"
          tone="neutral"
          value={
            isLoading && !data ? "…" : String(data?.summary?.stopped ?? "—")
          }
          subtitle="Exited or created"
          icon={SquareIcon}
        />
        <SummaryCard
          title="Unhealthy"
          tone="rose"
          value={
            isLoading && !data ? "…" : String(data?.summary?.unhealthy ?? "—")
          }
          subtitle="Failed health checks"
          icon={TriangleAlertIcon}
        />
        <SummaryCard
          title="Updated"
          tone="indigo"
          value={formatTimestamp(data?.timestamp) || "—"}
          subtitle="Live polling"
          icon={PackageIcon}
        />
      </section>

      <DashboardPanel
        title="All Containers"
        description="Status, image, resource usage, and control actions"
      >
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-xs">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Search containers"
              placeholder="Search name or image…"
              className="h-9 rounded-xl pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex gap-1 rounded-xl border border-border bg-background/60 p-1"
              role="group"
              aria-label="Filter by state"
            >
              {FILTERS.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  size="xs"
                  variant="ghost"
                  aria-pressed={filter === option.value}
                  className={cn(
                    "h-7 rounded-lg px-2.5 text-xs",
                    filter === option.value
                      ? "bg-primary/15 text-primary hover:bg-primary/20"
                      : "text-muted-foreground"
                  )}
                  onClick={() => setFilter(option.value)}
                >
                  {option.label}
                  <span className="font-mono opacity-70">
                    {counts[option.value]}
                  </span>
                </Button>
              ))}
            </div>
            <div
              className="inline-flex gap-1 rounded-xl border border-border bg-background/60 p-1"
              role="group"
              aria-label="Layout"
            >
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="Card view"
                aria-pressed={view === "cards"}
                className={cn(
                  "size-7 rounded-lg",
                  view === "cards" && "bg-primary/15 text-primary"
                )}
                onClick={() => setView("cards")}
              >
                <LayoutGridIcon />
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="Table view"
                aria-pressed={view === "table"}
                className={cn(
                  "size-7 rounded-lg",
                  view === "table" && "bg-primary/15 text-primary"
                )}
                onClick={() => setView("table")}
              >
                <ListIcon />
              </Button>
            </div>
          </div>
        </div>

        {containers.length > 0 ? (
          view === "cards" ? (
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {containers.map((container) => (
                <ContainerCard
                  key={container.id}
                  container={container}
                  onActionComplete={handleActionComplete}
                />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Image</th>
                    <th className="px-4 py-3 font-medium">CPU</th>
                    <th className="px-4 py-3 font-medium">Memory</th>
                    <th className="px-4 py-3 font-medium">Network</th>
                    <th className="px-4 py-3 font-medium">Restarts</th>
                    <th className="px-4 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {containers.map((container) => (
                    <tr
                      key={container.id}
                      className="border-b border-border/70 last:border-b-0"
                    >
                      <td className="px-4 py-3">
                        <div>
                          <p className="font-medium">{container.name}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {container.id}
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusIndicator
                          status={getContainerStatusLevel(
                            container.state,
                            container.health
                          )}
                          label={getContainerStatusLabel(
                            container.state,
                            container.health
                          )}
                        />
                      </td>
                      <td className="max-w-48 truncate px-4 py-3 text-muted-foreground">
                        {container.image}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {container.cpuPercent !== null
                          ? formatPercent(container.cpuPercent)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {container.memoryUsage !== null
                          ? `${formatBytesCompact(container.memoryUsage)}${
                              container.memoryLimit
                                ? ` / ${formatBytesCompact(container.memoryLimit)}`
                                : ""
                            }`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {container.networkRx !== null &&
                        container.networkTx !== null ? (
                          <>
                            ↓ {formatBytesCompact(container.networkRx)}
                            <br />↑ {formatBytesCompact(container.networkTx)}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {container.restartCount}
                      </td>
                      <td className="px-4 py-3">
                        <ContainerControls
                          container={container}
                          onActionComplete={handleActionComplete}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border bg-muted/20">
            <p className="text-xs text-muted-foreground">
              {isLoading
                ? "Loading containers…"
                : allContainers.length > 0
                  ? "No containers match this filter"
                  : "No containers found"}
            </p>
          </div>
        )}
      </DashboardPanel>

      <AuditLogPanel />
    </div>
  );
}
