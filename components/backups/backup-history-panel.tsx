"use client";

import { useState } from "react";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  DownloadIcon,
  LoaderCircleIcon,
  Trash2Icon,
} from "lucide-react";

import { DashboardPanel } from "@/components/dashboard/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { BackupHistoryWithJob } from "@/hooks/useBackups";
import { formatBytesCompact } from "@/lib/monitoring/format";

type BackupHistoryPanelProps = {
  history: BackupHistoryWithJob[];
  isLoading: boolean;
  onRefresh: () => void;
};

export function BackupHistoryPanel({
  history,
  isLoading,
  onRefresh,
}: BackupHistoryPanelProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this backup file?")) return;

    setDeletingId(id);
    try {
      const res = await fetch(`/api/backups/history/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!res.ok) {
        throw new Error("Failed to delete backup");
      }
      onRefresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <DashboardPanel
      title="Backup History & Archives"
      description="Recent backup executions, compressed archive files, and download links"
    >
      {history && history.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">App / Job</th>
                <th className="px-4 py-3 font-medium">Container</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Size</th>
                <th className="px-4 py-3 font-medium">Duration</th>
                <th className="px-4 py-3 font-medium">Archive File</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {history.map((entry) => {
                const isSuccess = entry.status === "SUCCESS";
                const isFailed = entry.status === "FAILED";
                const isRunning = entry.status === "RUNNING";

                return (
                  <tr key={entry.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(entry.startedAt).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">
                      {entry.job.name}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {entry.job.containerName}
                    </td>
                    <td className="px-4 py-3">
                      {isSuccess && (
                        <Badge
                          variant="outline"
                          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-500 gap-1 text-[11px]"
                        >
                          <CheckCircle2Icon className="size-3" />
                          Success
                        </Badge>
                      )}
                      {isFailed && (
                        <Badge
                          variant="outline"
                          className="border-destructive/30 bg-destructive/10 text-destructive gap-1 text-[11px]"
                          title={entry.errorMessage || "Backup failed"}
                        >
                          <AlertCircleIcon className="size-3" />
                          Failed
                        </Badge>
                      )}
                      {isRunning && (
                        <Badge
                          variant="outline"
                          className="border-blue-500/30 bg-blue-500/10 text-blue-500 gap-1 text-[11px]"
                        >
                          <LoaderCircleIcon className="size-3 animate-spin" />
                          Running
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {entry.fileSizeBytes != null
                        ? formatBytesCompact(entry.fileSizeBytes)
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {entry.durationMs != null
                        ? `${(entry.durationMs / 1000).toFixed(1)}s`
                        : "—"}
                    </td>
                    <td
                      className="px-4 py-3 font-mono text-xs text-muted-foreground max-w-[200px] truncate"
                      title={entry.fileName || ""}
                    >
                      {entry.fileName || (entry.errorMessage ?? "—")}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {isSuccess && entry.fileName && (
                          <a
                            href={`/api/backups/download/${entry.id}`}
                            download={entry.fileName}
                            className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-muted hover:text-foreground"
                          >
                            <DownloadIcon className="size-3.5" />
                            Download
                          </a>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                          onClick={() => handleDelete(entry.id)}
                          disabled={deletingId === entry.id || isRunning}
                        >
                          {deletingId === entry.id ? (
                            <LoaderCircleIcon className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2Icon className="size-3.5" />
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="py-12 text-center text-sm text-muted-foreground">
          {isLoading ? "Loading backup history…" : "No backup records found"}
        </div>
      )}
    </DashboardPanel>
  );
}
