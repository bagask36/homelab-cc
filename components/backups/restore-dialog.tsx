"use client";

import { useState } from "react";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  LoaderCircleIcon,
  RotateCcwIcon,
  XCircleIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { sendJson } from "@/hooks/useAlertSettings";
import { useRestoreRuns, type BackupHistoryWithJob } from "@/hooks/useBackups";
import { cn } from "@/lib/utils";
import type { RestoreRunView } from "@/types/offsite";

function contentsOf(fileName: string) {
  if (fileName.endsWith("_db.sql.gz")) return { database: true, files: false };
  if (fileName.endsWith("_files.tar.gz")) return { database: false, files: true };
  return { database: true, files: true };
}

const DB_LABEL: Record<string, string> = {
  POSTGRES: "PostgreSQL",
  MYSQL: "MySQL / MariaDB",
  MONGODB: "MongoDB",
  SQLITE: "SQLite",
};

export function RestoreDialog({
  entry,
  onClose,
  onFinished,
}: {
  entry: BackupHistoryWithJob;
  onClose: () => void;
  onFinished: () => void;
}) {
  const contents = contentsOf(entry.fileName ?? "");
  const [restoreDatabase, setRestoreDatabase] = useState(contents.database);
  const [restoreFiles, setRestoreFiles] = useState(contents.files);
  const [safetyBackup, setSafetyBackup] = useState(true);
  const [stopContainer, setStopContainer] = useState(true);
  const [confirmText, setConfirmText] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data } = useRestoreRuns(Boolean(runId));
  const run = runId ? data?.runs.find((r) => r.id === runId) : undefined;
  const finished = run && run.status !== "running";

  const confirmWord = entry.job.containerName;
  const canStart =
    (restoreDatabase || restoreFiles) && confirmText.trim() === confirmWord;
  const onlyOffsite = !entry.filePath;

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const result = (await sendJson(
        `/api/backups/history/${entry.id}/restore`,
        "POST",
        { restoreDatabase, restoreFiles, safetyBackup, stopContainer }
      )) as { run: RestoreRunView };
      setRunId(result.run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start restore");
    } finally {
      setStarting(false);
    }
  }

  function close() {
    if (finished) onFinished();
    onClose();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && (!runId || finished)) close();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Restore {entry.job.name}</DialogTitle>
          <DialogDescription>
            <span className="font-mono">{entry.fileName}</span> from{" "}
            {new Date(entry.startedAt).toLocaleString()}
            {onlyOffsite && " · will be downloaded from offsite storage"}
          </DialogDescription>
        </DialogHeader>

        {!runId ? (
          <div className="grid gap-4 px-6 py-4 text-sm">
            <div className="flex gap-3 rounded-lg border border-chart-4/40 bg-chart-4/10 p-3 text-xs">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-chart-4" />
              <p>
                This replaces live data in <b>{entry.job.containerName}</b>.
                {contents.database &&
                  entry.job.databaseType === "POSTGRES" &&
                  " The PostgreSQL database is dropped and recreated."}{" "}
                Files that exist now but not in the backup are left in place.
              </p>
            </div>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-xs font-medium text-muted-foreground">
                Restore
              </legend>
              <label className={cn("flex items-center gap-2", !contents.database && "opacity-50")}>
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={restoreDatabase}
                  disabled={!contents.database}
                  onChange={(e) => setRestoreDatabase(e.target.checked)}
                />
                Database
                {contents.database && (
                  <span className="text-muted-foreground">
                    ({DB_LABEL[entry.job.databaseType] ?? entry.job.databaseType})
                  </span>
                )}
              </label>
              <label className={cn("flex items-center gap-2", !contents.files && "opacity-50")}>
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={restoreFiles}
                  disabled={!contents.files}
                  onChange={(e) => setRestoreFiles(e.target.checked)}
                />
                Files
                {contents.files && entry.job.filePath && (
                  <span className="font-mono text-xs text-muted-foreground">
                    {entry.job.filePath}
                  </span>
                )}
              </label>
            </fieldset>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-xs font-medium text-muted-foreground">
                Safety
              </legend>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={safetyBackup}
                  onChange={(e) => setSafetyBackup(e.target.checked)}
                />
                Back up the current state first (recommended)
              </label>
              <label className={cn("flex items-center gap-2", !restoreFiles && "opacity-50")}>
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={stopContainer}
                  disabled={!restoreFiles}
                  onChange={(e) => setStopContainer(e.target.checked)}
                />
                Stop the container while files are replaced
              </label>
            </fieldset>

            <div className="grid gap-1.5">
              <label htmlFor="restore-confirm" className="text-xs text-muted-foreground">
                Type <span className="font-mono text-foreground">{confirmWord}</span> to confirm
              </label>
              <Input
                id="restore-confirm"
                autoComplete="off"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
              />
            </div>

            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
        ) : (
          <div className="grid gap-3 px-6 py-4 text-sm">
            <div className="flex items-center gap-2 font-medium">
              {!run || run.status === "running" ? (
                <LoaderCircleIcon className="size-4 animate-spin text-chart-3" />
              ) : run.status === "success" ? (
                <CheckCircle2Icon className="size-4 text-chart-1" />
              ) : (
                <XCircleIcon className="size-4 text-chart-5" />
              )}
              {run?.status === "success"
                ? "Restore finished"
                : run?.status === "failed"
                  ? "Restore failed"
                  : (run?.step ?? "Starting…")}
            </div>
            <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-background/60 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
              {run?.log.join("\n") || "Waiting for the first step…"}
            </pre>
            {run?.status === "failed" && run.error && (
              <p className="text-xs text-destructive">{run.error}</p>
            )}
          </div>
        )}

        <DialogFooter>
          {!runId ? (
            <>
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={!canStart || starting}
                onClick={() => void start()}
              >
                {starting ? <LoaderCircleIcon className="animate-spin" /> : <RotateCcwIcon />}
                Restore
              </Button>
            </>
          ) : (
            <Button type="button" disabled={!finished} onClick={close}>
              Close
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
