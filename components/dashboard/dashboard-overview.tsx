"use client";

import { useState } from "react";

import { AlertsPanel } from "@/components/alerts/alerts-panel";
import { DockerOverviewPanel } from "@/components/docker/docker-overview-panel";
import { MetricsCharts } from "@/components/dashboard/metrics-charts";
import { NetworkChart } from "@/components/dashboard/network-chart";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { ServicesPanel } from "@/components/services/services-panel";
import { ChartRangeSelector } from "@/components/shared/chart-range-selector";
import { Badge } from "@/components/ui/badge";
import type { MetricsHistoryRange } from "@/types/metrics-history";
import { useMetrics } from "@/hooks/useMetrics";
import { useStorage } from "@/hooks/useStorage";
import {
  formatLoadAverage,
  formatMemorySummary,
  formatPercent,
  formatStorageSummary,
  formatUptime,
} from "@/lib/monitoring/format";
import {
  CpuIcon,
  HardDriveIcon,
  MemoryStickIcon,
  PackageIcon,
} from "lucide-react";
import { useNetwork } from "@/hooks/useNetwork";
import { useDocker } from "@/hooks/useDocker";
import { useSession } from "@/hooks/useSession";

function greeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function DashboardOverview() {
  const [chartRange, setChartRange] = useState<MetricsHistoryRange>("live");
  const { data, error, isLoading } = useMetrics();
  const { data: storageData, isLoading: storageLoading } = useStorage();
  const { data: networkData } = useNetwork();
  const { data: dockerData, isLoading: dockerLoading } = useDocker();
  const { data: session } = useSession();
  const username = session?.user?.username;
  const dockerTotal = dockerData?.summary?.total ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-3xl font-semibold" suppressHydrationWarning>
            {greeting()}
            {username ? `, ${username}` : ""}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            System health and service status at a glance
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data?.os && (
            <Badge variant="outline" className="h-7 rounded-full px-3 font-mono font-normal">
              {data.os.platform} · {data.os.arch}
            </Badge>
          )}
          <Badge variant="outline" className="h-7 rounded-full px-3 font-mono font-normal">
            Uptime {formatUptime(data?.uptime)}
          </Badge>
        </div>
      </div>

      {error && !data && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Unable to load system metrics. {error.message}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="CPU Usage"
          value={isLoading && !data ? "…" : formatPercent(data?.cpu?.usage)}
          subtitle={`Load ${formatLoadAverage(data?.cpu?.loadAverage)}`}
          icon={CpuIcon}
          tone="teal"
          percent={data?.cpu?.usage}
        />
        <SummaryCard
          title="Memory"
          value={
            isLoading && !data
              ? "…"
              : formatPercent(data?.memory?.usagePercent)
          }
          subtitle={
            data?.memory?.nodes && data.memory.nodes.length > 1
              ? `${data.memory.nodes.length} nodes · ${formatMemorySummary(data.memory)}`
              : formatMemorySummary(data?.memory)
          }
          icon={MemoryStickIcon}
          tone="indigo"
          percent={data?.memory?.usagePercent}
        />
        <SummaryCard
          title="Storage"
          value={
            storageLoading && !storageData
              ? "…"
              : formatPercent(storageData?.summary?.usagePercent)
          }
          subtitle={formatStorageSummary(storageData?.summary)}
          icon={HardDriveIcon}
          tone="sky"
          percent={storageData?.summary?.usagePercent}
        />
        <SummaryCard
          title="Docker"
          value={
            dockerLoading && !dockerData
              ? "…"
              : `${dockerData?.summary?.running ?? "—"} running`
          }
          subtitle={`${dockerData?.summary?.stopped ?? "—"} stopped · ${dockerData?.summary?.unhealthy ?? 0} unhealthy`}
          icon={PackageIcon}
          tone="sky"
          percent={
            dockerTotal > 0
              ? ((dockerData?.summary?.running ?? 0) / dockerTotal) * 100
              : undefined
          }
          warnWhenHigh={false}
        />
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold">Metrics history</h3>
          <p className="text-xs text-muted-foreground">
            Live polling or stored snapshots from PostgreSQL
          </p>
        </div>
        <ChartRangeSelector value={chartRange} onChange={setChartRange} />
      </div>

      <MetricsCharts
        cpu={data?.cpu?.usage}
        memory={data?.memory?.usagePercent}
        nodes={data?.memory?.nodes}
        timestamp={data?.timestamp}
        range={chartRange}
      />

      <section className="grid gap-4 xl:grid-cols-3">
        <NetworkChart
          rxBytes={networkData?.totals?.rxBytes}
          txBytes={networkData?.totals?.txBytes}
          timestamp={networkData?.timestamp}
          className="xl:col-span-2"
          range={chartRange}
        />

        <DockerOverviewPanel />
      </section>

      <ServicesPanel />

      <AlertsPanel />
    </div>
  );
}
