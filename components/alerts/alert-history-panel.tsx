"use client";

import { DashboardPanel } from "@/components/dashboard/panel";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { Badge } from "@/components/ui/badge";
import { useAlertHistory } from "@/hooks/useAlertSettings";

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatDuration(fromIso: string, toIso: string | null) {
  const ms = (toIso ? new Date(toIso) : new Date()).getTime() -
    new Date(fromIso).getTime();
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

export function AlertHistoryPanel() {
  const { data, error, isLoading } = useAlertHistory(50);
  const events = data?.events ?? [];

  return (
    <DashboardPanel
      title="Alert history"
      description="Alerts that lasted past their rule's delay, kept for 90 days"
    >
      {error && !data ? (
        <p className="text-sm text-destructive">{error.message}</p>
      ) : events.length === 0 ? (
        <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20">
          <p className="text-sm text-muted-foreground">
            {isLoading ? "Loading history…" : "No alerts recorded yet"}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Alert</th>
                <th className="py-2 pr-3 font-medium">Severity</th>
                <th className="py-2 pr-3 font-medium">Started</th>
                <th className="py-2 pr-3 font-medium">Duration</th>
                <th className="py-2 font-medium">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {events.map((event) => (
                <tr key={event.id}>
                  <td className="py-2.5 pr-3">
                    <p className="font-medium">{event.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {event.message}
                      {event.source ? ` · ${event.source}` : ""}
                    </p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <StatusIndicator
                      status={
                        event.severity === "critical" ? "critical" : "warning"
                      }
                      label={event.severity}
                      className="capitalize"
                    />
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-muted-foreground">
                    {formatDateTime(event.startedAt)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-xs">
                    {formatDuration(event.startedAt, event.resolvedAt)}
                  </td>
                  <td className="py-2.5">
                    {event.resolvedAt ? (
                      <Badge variant="secondary">Resolved</Badge>
                    ) : (
                      <Badge variant="destructive">Ongoing</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardPanel>
  );
}
