"use client";

import { NetworkChart } from "@/components/dashboard/network-chart";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { DashboardPanel } from "@/components/dashboard/panel";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { useNetwork } from "@/hooks/useNetwork";
import {
  formatBytesCompact,
  formatBytesPerSecond,
  formatTimestamp,
} from "@/lib/monitoring/format";
import { ActivityIcon, ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function NetworkOverview() {
  const { data, error, isLoading } = useNetwork();
  const rates = useNetworkRates(
    data?.totals?.rxBytes,
    data?.totals?.txBytes,
    data?.timestamp
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Network</h2>
        <p className="text-sm text-muted-foreground">
          Interface traffic and throughput
        </p>
      </div>

      {error && !data && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Unable to load network metrics. {error.message}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <SummaryCard
          title="Download"
          tone="teal"
          value={
            isLoading && !data ? "…" : formatBytesPerSecond(rates.download)
          }
          subtitle={`Total ${formatBytesCompact(data?.totals?.rxBytes)}`}
          icon={ArrowDownIcon}
        />
        <SummaryCard
          title="Upload"
          tone="indigo"
          value={isLoading && !data ? "…" : formatBytesPerSecond(rates.upload)}
          subtitle={`Total ${formatBytesCompact(data?.totals?.txBytes)}`}
          icon={ArrowUpIcon}
        />
        <SummaryCard
          title="Interfaces"
          tone="sky"
          value={
            isLoading && !data ? "…" : String(data?.interfaces?.length ?? "—")
          }
          subtitle={`Updated ${formatTimestamp(data?.timestamp)}`}
          icon={ActivityIcon}
        />
      </section>

      <NetworkChart
        rxBytes={data?.totals?.rxBytes}
        txBytes={data?.totals?.txBytes}
        timestamp={data?.timestamp}
      />

      <DashboardPanel title="Interfaces" description="Per-interface counters">
        {data?.interfaces && data.interfaces.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.interfaces.map((iface) => {
              const up = iface.operstate === "up";
              const total = iface.rxBytes + iface.txBytes;
              const rxShare = total > 0 ? (iface.rxBytes / total) * 100 : 0;
              return (
                <li
                  key={iface.iface}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-background/40 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate font-mono text-sm font-semibold">
                      {iface.iface}
                    </p>
                    <StatusIndicator
                      status={up ? "healthy" : "unknown"}
                      label={iface.operstate}
                      variant="pill"
                      className="capitalize"
                    />
                  </div>
                  <div
                    className="flex h-1.5 overflow-hidden rounded-full bg-muted"
                    aria-hidden
                  >
                    {total > 0 && (
                      <>
                        <div
                          className="bg-chart-1"
                          style={{ width: `${rxShare}%` }}
                        />
                        <div className="flex-1 bg-chart-2" />
                      </>
                    )}
                  </div>
                  <div className="flex justify-between font-mono text-xs">
                    <span>
                      <span className="text-chart-1">↓</span>{" "}
                      {formatBytesCompact(iface.rxBytes)}
                    </span>
                    <span>
                      <span className="text-chart-2">↑</span>{" "}
                      {formatBytesCompact(iface.txBytes)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20">
            <p className="text-xs text-muted-foreground">
              {isLoading
                ? "Loading network data…"
                : "No interface data available"}
            </p>
          </div>
        )}
      </DashboardPanel>
    </div>
  );
}

function useNetworkRates(
  rxBytes?: number,
  txBytes?: number,
  timestamp?: string
) {
  const [rates, setRates] = useState({
    download: undefined as number | undefined,
    upload: undefined as number | undefined,
  });
  const previousRef = useRef<{
    rxBytes: number;
    txBytes: number;
    timestamp: number;
  } | null>(null);

  useEffect(() => {
    if (rxBytes === undefined || txBytes === undefined || !timestamp) return;

    const currentTime = new Date(timestamp).getTime();
    if (!Number.isFinite(currentTime)) return;

    queueMicrotask(() => {
      const previous = previousRef.current;
      previousRef.current = { rxBytes, txBytes, timestamp: currentTime };

      if (!previous) return;

      const elapsedSeconds = (currentTime - previous.timestamp) / 1000;
      if (elapsedSeconds <= 0) return;

      setRates({
        download: Math.max(0, (rxBytes - previous.rxBytes) / elapsedSeconds),
        upload: Math.max(0, (txBytes - previous.txBytes) / elapsedSeconds),
      });
    });
  }, [rxBytes, txBytes, timestamp]);

  return rates;
}
