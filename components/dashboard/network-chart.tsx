"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { DashboardPanel } from "@/components/dashboard/panel";
import { useMetricsHistory } from "@/hooks/useMetricsHistory";
import {
  formatBytesPerSecond,
  formatChartAxisLabel,
} from "@/lib/monitoring/format";
import type { MetricsHistoryRange } from "@/types/metrics-history";
import type { NetworkHistoryPoint } from "@/types/network";

const MAX_LIVE_POINTS = 30;

type NetworkChartProps = {
  rxBytes?: number;
  txBytes?: number;
  timestamp?: string;
  className?: string;
  range?: MetricsHistoryRange;
};

export function NetworkChart({
  rxBytes,
  txBytes,
  timestamp,
  className,
  range = "live",
}: NetworkChartProps) {
  const liveHistory = useLiveNetworkHistory(rxBytes, txBytes, timestamp, range);
  const { data: historyData, error, isLoading } = useMetricsHistory(range);

  const history = useMemo(() => {
    if (range === "live") {
      return liveHistory;
    }

    return (
      historyData?.points
        .filter(
          (point) =>
            point.networkRxRate !== undefined &&
            point.networkTxRate !== undefined
        )
        .map((point) => ({
          time: formatChartAxisLabel(point.timestamp, range),
          download: point.networkRxRate!,
          upload: point.networkTxRate!,
        })) ?? []
    );
  }, [historyData?.points, liveHistory, range]);

  const gradientId = useId().replace(/:/g, "");
  const latest = history.at(-1);
  const isHistoricalLoading =
    range !== "live" && isLoading && !historyData && !error;
  const description =
    range === "live"
      ? "Download and upload throughput"
      : `Throughput over the last ${range}`;

  return (
    <DashboardPanel
      title="Network Traffic"
      description={description}
      className={className}
    >
      {history.length > 0 ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-2 rounded-lg bg-chart-1/10 px-3 py-1.5 text-xs text-muted-foreground">
              <span className="size-2 rounded-full bg-chart-1" aria-hidden />
              Download
              <span className="font-mono font-medium text-foreground">
                {formatBytesPerSecond(latest?.download)}
              </span>
            </span>
            <span className="inline-flex items-center gap-2 rounded-lg bg-chart-2/10 px-3 py-1.5 text-xs text-muted-foreground">
              <span className="size-2 rounded-full bg-chart-2" aria-hidden />
              Upload
              <span className="font-mono font-medium text-foreground">
                {formatBytesPerSecond(latest?.upload)}
              </span>
            </span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={history}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={`${gradientId}-dl`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id={`${gradientId}-ul`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  strokeDasharray="3 3"
                  className="stroke-border"
                />
                <XAxis
                  dataKey="time"
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(value) =>
                    formatBytesPerSecond(Number(value))
                  }
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                  formatter={(value, name) => [
                    formatBytesPerSecond(Number(value)),
                    name === "download" ? "Download" : "Upload",
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="download"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  fill={`url(#${gradientId}-dl)`}
                  dot={false}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="upload"
                  stroke="var(--chart-2)"
                  strokeWidth={2}
                  fill={`url(#${gradientId}-ul)`}
                  dot={false}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-border bg-muted/20">
          <p className="text-xs text-muted-foreground">
            {isHistoricalLoading
              ? "Loading historical network data…"
              : range === "live"
                ? "Collecting network samples…"
                : "No historical network data yet"}
          </p>
        </div>
      )}
    </DashboardPanel>
  );
}

function useLiveNetworkHistory(
  rxBytes: number | undefined,
  txBytes: number | undefined,
  timestamp: string | undefined,
  range: MetricsHistoryRange
): NetworkHistoryPoint[] {
  const [history, setHistory] = useState<NetworkHistoryPoint[]>([]);
  const previousRef = useRef<{
    rxBytes: number;
    txBytes: number;
    timestamp: number;
  } | null>(null);

  useEffect(() => {
    if (range !== "live") {
      queueMicrotask(() => {
        setHistory([]);
        previousRef.current = null;
      });
      return;
    }

    if (rxBytes === undefined || txBytes === undefined || !timestamp) return;

    const currentTime = new Date(timestamp).getTime();
    if (!Number.isFinite(currentTime)) return;

    queueMicrotask(() => {
      const previous = previousRef.current;
      previousRef.current = { rxBytes, txBytes, timestamp: currentTime };

      if (!previous) return;

      const elapsedSeconds = (currentTime - previous.timestamp) / 1000;
      if (elapsedSeconds <= 0) return;

      const download = Math.max(
        0,
        (rxBytes - previous.rxBytes) / elapsedSeconds
      );
      const upload = Math.max(
        0,
        (txBytes - previous.txBytes) / elapsedSeconds
      );
      const time = new Date(timestamp).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      setHistory((current) => {
        const last = current.at(-1);
        if (
          last?.time === time &&
          last.download === download &&
          last.upload === upload
        ) {
          return current;
        }

        return [...current, { time, download, upload }].slice(-MAX_LIVE_POINTS);
      });
    });
  }, [range, rxBytes, timestamp, txBytes]);

  return history;
}
