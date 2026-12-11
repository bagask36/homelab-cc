"use client";

import {
  AlertTriangleIcon,
  ShieldAlertIcon,
  TriangleAlertIcon,
} from "lucide-react";

import { AlertHistoryPanel } from "@/components/alerts/alert-history-panel";
import { AlertRulesPanel } from "@/components/alerts/alert-rules-panel";
import { NotificationChannelsPanel } from "@/components/alerts/notification-channels-panel";
import { DashboardPanel } from "@/components/dashboard/panel";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { Badge } from "@/components/ui/badge";
import { useAlerts } from "@/hooks/useAlerts";
import { formatTimestamp } from "@/lib/monitoring/format";
import { alertSeverityToStatusLevel, alertTypeLabel } from "@/types/alert";

export function AlertsOverview() {
  const { data, error, isLoading } = useAlerts();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Alerts</h2>
        <p className="text-sm text-muted-foreground">
          Live warnings, notification channels, rules and history
        </p>
      </div>

      {error && !data && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Unable to load alerts. {error.message}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Total alerts"
          tone="indigo"
          value={isLoading && !data ? "…" : String(data?.summary.total ?? 0)}
          subtitle={`Updated ${formatTimestamp(data?.timestamp)}`}
          icon={TriangleAlertIcon}
        />
        <SummaryCard
          title="Critical"
          tone="rose"
          value={isLoading && !data ? "…" : String(data?.summary.critical ?? 0)}
          subtitle="Requires immediate attention"
          icon={ShieldAlertIcon}
        />
        <SummaryCard
          title="Warnings"
          tone="amber"
          value={isLoading && !data ? "…" : String(data?.summary.warning ?? 0)}
          subtitle="Monitor closely"
          icon={AlertTriangleIcon}
        />
        <SummaryCard
          title="Status"
          tone={
            data?.summary.critical
              ? "rose"
              : data?.summary.warning
                ? "amber"
                : "teal"
          }
          value={
            isLoading && !data
              ? "…"
              : data?.summary.total
                ? data.summary.critical > 0
                  ? "Critical"
                  : "Warning"
                : "Clear"
          }
          subtitle={
            data?.summary.total
              ? `${data.summary.total} active alert(s)`
              : "All checks passing"
          }
          icon={TriangleAlertIcon}
        />
      </section>

      <DashboardPanel
        title="All active alerts"
        description="Sorted by severity, refreshed every 3 seconds"
      >
        {data?.alerts && data.alerts.length > 0 ? (
          <ul className="divide-y divide-border rounded-xl border border-border bg-background/40">
            {data.alerts.map((alert) => (
              <li
                key={alert.id}
                className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 gap-3">
                  <span
                    className={
                      alert.severity === "critical"
                        ? "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-chart-5/12 text-chart-5"
                        : "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-chart-4/12 text-chart-4"
                    }
                    aria-hidden
                  >
                    {alert.severity === "critical" ? (
                      <ShieldAlertIcon className="size-4" />
                    ) : (
                      <AlertTriangleIcon className="size-4" />
                    )}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium">{alert.title}</p>
                      <Badge variant="outline">
                        {alertTypeLabel(alert.type)}
                      </Badge>
                      {alert.muted && <Badge variant="secondary">Muted</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {alert.message}
                    </p>
                    {alert.source && (
                      <p className="text-xs text-muted-foreground">
                        Source: {alert.source}
                      </p>
                    )}
                  </div>
                </div>
                <StatusIndicator
                  status={alertSeverityToStatusLevel(alert.severity)}
                  label={alert.severity}
                  variant="pill"
                  className="shrink-0 self-start capitalize sm:self-center"
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20">
            <p className="text-sm text-muted-foreground">
              {isLoading ? "Evaluating alerts…" : "No active alerts"}
            </p>
          </div>
        )}
      </DashboardPanel>

      <NotificationChannelsPanel />

      <AlertRulesPanel />

      <AlertHistoryPanel />
    </div>
  );
}
