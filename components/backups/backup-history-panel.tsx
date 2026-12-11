"use client";

import { useState } from "react";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  CloudIcon,
  CloudOffIcon,
  CloudUploadIcon,
  DownloadIcon,
  LoaderCircleIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react";

import { DashboardPanel } from "@/components/dashboard/panel";
import { Badge } from "@/components/ui/badge";
import { RestoreDialog } from "@/components/backups/restore-dialog";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/hooks/useAlertSettings";
import type {
  BackupHistoryUpload,
  BackupHistoryWithJob,
} from "@/hooks/useBackups";
import { formatBytesCompact } from "@/lib/monitoring/format";
import { cn } from "@/lib/utils";

function groupByDay(
  history: BackupHistoryWithJob[]
): [string, BackupHistoryWithJob[]][] {
  const groups = new Map<string, BackupHistoryWithJob[]>();
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86_400_000).toDateString();

  for (const entry of history) {
    const date = new Date(entry.startedAt);
    const key =
      date.toDateString() === today
        ? "Today"
        : date.toDateString() === yesterday
          ? "Yesterday"
          : date.toLocaleDateString(undefined, {
              weekday: "short",
              day: "numeric",
              month: "short",
            });
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }

  return [...groups.entries()];
}

function UploadBadge({ upload }: { upload: BackupHistoryUpload }) {
  const name = upload.target.name;
  if (upload.status === "SUCCESS") {
    return (
      <Badge className="gap-1 bg-chart-2/12 text-[11px] text-chart-2" title={`Stored on ${name}`}>
        <CloudIcon />
        {name}
      </Badge>
    );
  }
  if (upload.status === "FAILED") {
    return (
      <Badge
        className="gap-1 bg-chart-5/12 text-[11px] text-chart-5"
        title={upload.error ?? `Upload to ${name} failed`}
      >
        <CloudOffIcon />
        {name}
      </Badge>
    );
  }
  return (
    <Badge className="gap-1 bg-chart-3/12 text-[11px] text-chart-3" title={`Uploading to ${name}`}>
      <LoaderCircleIcon className="animate-spin" />
      {name}
    </Badge>
  );
}

type BackupHistoryPanelProps = {
  history: BackupHistoryWithJob[];
  isLoading: boolean;
  onRefresh: () => void;
  hasOffsiteTargets?: boolean;
};

export function BackupHistoryPanel({
  history,
  isLoading,
  onRefresh,
  hasOffsiteTargets = false,
}: BackupHistoryPanelProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<BackupHistoryWithJob | null>(null);

  async function handleUpload(id: string) {
    setUploadingId(id);
    try {
      await sendJson(`/api/backups/history/${id}/offsite`, "POST");
      onRefresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingId(null);
    }
  }

  async function handleDelete(id: string) {
    if (
      !confirm(
        "Delete this backup? The local file and every offsite copy are removed."
      )
    )
      return;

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
        <ol className="space-y-6">
          {groupByDay(history).map(([day, entries]) => (
            <li key={day}>
              <p className="mb-3 text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                {day}
              </p>
              <ol className="relative space-y-3 border-l border-border pl-6">
                {entries.map((entry) => {
                  const isSuccess = entry.status === "SUCCESS";
                  const isFailed = entry.status === "FAILED";
                  const isRunning =
                    entry.status === "RUNNING" || entry.status === "PENDING";

                  return (
                    <li key={entry.id} className="relative">
                      <span
                        className={cn(
                          "absolute top-4 -left-[31px] flex size-4 items-center justify-center rounded-full ring-4 ring-card",
                          isSuccess && "bg-chart-1",
                          isFailed && "bg-chart-5",
                          isRunning && "bg-chart-3"
                        )}
                        aria-hidden
                      />
                      <div className="flex flex-col gap-3 rounded-xl border border-border bg-background/40 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium">{entry.job.name}</p>
                            {isSuccess && (
                              <Badge className="gap-1 bg-chart-1/12 text-[11px] text-chart-1">
                                <CheckCircle2Icon />
                                Success
                              </Badge>
                            )}
                            {isFailed && (
                              <Badge
                                className="gap-1 bg-chart-5/12 text-[11px] text-chart-5"
                                title={entry.errorMessage || "Backup failed"}
                              >
                                <AlertCircleIcon />
                                Failed
                              </Badge>
                            )}
                            {isRunning && (
                              <Badge className="gap-1 bg-chart-3/12 text-[11px] text-chart-3">
                                <LoaderCircleIcon className="animate-spin" />
                                Running
                              </Badge>
                            )}
                            {isSuccess && !entry.filePath && (
                              <Badge
                                variant="outline"
                                className="text-[11px]"
                                title="The local file expired; this backup only exists offsite"
                              >
                                Offsite only
                              </Badge>
                            )}
                            {entry.uploads?.map((upload) => (
                              <UploadBadge key={upload.id} upload={upload} />
                            ))}
                          </div>
                          <p className="font-mono text-xs text-muted-foreground">
                            {new Date(entry.startedAt).toLocaleTimeString(
                              undefined,
                              { hour: "2-digit", minute: "2-digit" }
                            )}{" "}
                            · {entry.job.containerName}
                            {entry.fileSizeBytes != null &&
                              ` · ${formatBytesCompact(entry.fileSizeBytes)}`}
                            {entry.durationMs != null &&
                              ` · ${(entry.durationMs / 1000).toFixed(1)}s`}
                          </p>
                          {(entry.fileName || entry.errorMessage) && (
                            <p
                              className={cn(
                                "truncate font-mono text-xs",
                                isFailed
                                  ? "text-chart-5"
                                  : "text-muted-foreground"
                              )}
                              title={entry.fileName || entry.errorMessage || ""}
                            >
                              {entry.fileName || entry.errorMessage}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {isSuccess && entry.fileName && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 rounded-lg px-2.5 text-xs"
                              onClick={() => setRestoring(entry)}
                            >
                              <RotateCcwIcon className="size-3.5" />
                              Restore
                            </Button>
                          )}
                          {isSuccess &&
                            entry.filePath &&
                            hasOffsiteTargets &&
                            entry.uploads?.every((u) => u.status !== "SUCCESS") && (
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Upload offsite now"
                                title="Upload offsite now"
                                className="text-muted-foreground"
                                disabled={uploadingId === entry.id}
                                onClick={() => void handleUpload(entry.id)}
                              >
                                {uploadingId === entry.id ? (
                                  <LoaderCircleIcon className="size-3.5 animate-spin" />
                                ) : (
                                  <CloudUploadIcon className="size-3.5" />
                                )}
                              </Button>
                            )}
                          {isSuccess && entry.fileName && entry.filePath && (
                            <a
                              href={`/api/backups/download/${entry.id}`}
                              download={entry.fileName}
                              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium hover:bg-muted hover:text-foreground"
                            >
                              <DownloadIcon className="size-3.5" />
                              Download
                            </a>
                          )}
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Delete backup"
                            className="text-muted-foreground hover:text-destructive"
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
                      </div>
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      ) : (
        <div className="py-12 text-center text-sm text-muted-foreground">
          {isLoading ? "Loading backup history…" : "No backup records found"}
        </div>
      )}

      {restoring && (
        <RestoreDialog
          entry={restoring}
          onClose={() => setRestoring(null)}
          onFinished={onRefresh}
        />
      )}
    </DashboardPanel>
  );
}
