"use client";

import { useState } from "react";
import {
  ArchiveIcon,
  CalendarIcon,
  CheckCircle2Icon,
  HardDriveIcon,
  LoaderCircleIcon,
  PlayIcon,
  PowerIcon,
  Trash2Icon,
} from "lucide-react";

import { BackupHistoryPanel } from "@/components/backups/backup-history-panel";
import { CreateJobDialog } from "@/components/backups/create-job-dialog";
import { OffsiteTargetsPanel } from "@/components/backups/offsite-targets-panel";
import { DashboardPanel } from "@/components/dashboard/panel";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  useBackupHistory,
  useBackupJobs,
  useOffsiteTargets,
} from "@/hooks/useBackups";
import { formatBytesCompact } from "@/lib/monitoring/format";

export function BackupsOverview() {
  const { jobs, isLoading: isJobsLoading, mutate: mutateJobs } = useBackupJobs();
  const {
    history,
    isLoading: isHistoryLoading,
    mutate: mutateHistory,
  } = useBackupHistory(50);
  const { data: offsite } = useOffsiteTargets();

  const [runningJobId, setRunningJobId] = useState<string | null>(null);
  const [togglingJobId, setTogglingJobId] = useState<string | null>(null);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);

  function refreshAll() {
    void mutateJobs();
    void mutateHistory();
  }

  async function handleRunNow(jobId: string) {
    setRunningJobId(jobId);
    try {
      const res = await fetch(`/api/backups/jobs/${jobId}/run`, {
        method: "POST",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.errors?.[0] || "Backup run failed");
      }
      refreshAll();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Backup trigger failed");
    } finally {
      setRunningJobId(null);
    }
  }

  async function handleToggleEnabled(jobId: string, currentEnabled: boolean) {
    setTogglingJobId(jobId);
    try {
      const res = await fetch(`/api/backups/jobs/${jobId}`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !currentEnabled }),
      });
      if (!res.ok) {
        throw new Error("Failed to update job");
      }
      refreshAll();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Toggle failed");
    } finally {
      setTogglingJobId(null);
    }
  }

  async function handleDeleteJob(jobId: string) {
    if (
      !confirm(
        "Are you sure you want to delete this backup job? Its existing history records will also be removed."
      )
    ) {
      return;
    }

    setDeletingJobId(jobId);
    try {
      const res = await fetch(`/api/backups/jobs/${jobId}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!res.ok) {
        throw new Error("Failed to delete job");
      }
      refreshAll();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingJobId(null);
    }
  }

  // Calculate stats
  const totalJobs = jobs.length;
  const successfulRuns = history.filter((h) => h.status === "SUCCESS").length;
  const totalStorageBytes = history
    .filter((h) => h.status === "SUCCESS" && h.fileSizeBytes != null)
    .reduce((acc, h) => acc + (h.fileSizeBytes ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Backups</h2>
          <p className="text-sm text-muted-foreground">
            Centralized backup orchestrator for container databases and file
            attachments with automatic 7-day retention.
          </p>
        </div>
        <CreateJobDialog onCreated={refreshAll} />
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Backup Jobs"
          tone="indigo"
          value={isJobsLoading ? "…" : String(totalJobs)}
          subtitle="Configured apps"
          icon={ArchiveIcon}
        />
        <SummaryCard
          title="Successful Runs"
          tone="teal"
          value={isHistoryLoading ? "…" : String(successfulRuns)}
          subtitle="Completed backups"
          icon={CheckCircle2Icon}
        />
        <SummaryCard
          title="Backup Storage"
          tone="sky"
          value={isHistoryLoading ? "…" : formatBytesCompact(totalStorageBytes)}
          subtitle="Total archive sizes"
          icon={HardDriveIcon}
        />
        <SummaryCard
          title="Auto-Retention"
          tone="amber"
          value="7 Days"
          subtitle="Auto-cleaned weekly"
          icon={CalendarIcon}
        />
      </section>

      {/* Backup Jobs List */}
      <DashboardPanel
        title="Configured Backup Jobs"
        description="Active jobs running on schedule with automatic retention cleanup"
      >
        {jobs && jobs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">App Name</th>
                  <th className="px-4 py-3 font-medium">Container</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Schedule</th>
                  <th className="px-4 py-3 font-medium">Retention</th>
                  <th className="px-4 py-3 font-medium">Last Status</th>
                  <th className="px-4 py-3 font-medium">Next Run</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {jobs.map((job) => {
                  const isRunning = runningJobId === job.id;
                  const isToggling = togglingJobId === job.id;
                  const isDeleting = deletingJobId === job.id;

                  return (
                    <tr key={job.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <span
                            className={`size-2 rounded-full ${
                              job.enabled ? "bg-emerald-500" : "bg-muted-foreground"
                            }`}
                          />
                          {job.name}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {job.containerName}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <Badge variant="outline" className="text-[11px]">
                          {job.backupType}
                          {job.databaseType !== "NONE" &&
                            ` (${job.databaseType})`}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {job.cronSchedule}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {job.retentionDays} days
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {job.lastStatus === "SUCCESS" && (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-[11px]"
                          >
                            Success
                          </Badge>
                        )}
                        {job.lastStatus === "FAILED" && (
                          <Badge
                            variant="outline"
                            className="border-destructive/30 bg-destructive/10 text-destructive text-[11px]"
                          >
                            Failed
                          </Badge>
                        )}
                        {job.lastStatus === "RUNNING" && (
                          <Badge
                            variant="outline"
                            className="border-blue-500/30 bg-blue-500/10 text-blue-500 text-[11px]"
                          >
                            Running
                          </Badge>
                        )}
                        {!job.lastStatus && (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {job.nextRunAt && job.enabled
                          ? new Date(job.nextRunAt).toLocaleString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "Disabled"}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="default"
                            size="sm"
                            className="h-8 gap-1.5 px-3 text-xs"
                            onClick={() => handleRunNow(job.id)}
                            disabled={isRunning}
                          >
                            {isRunning ? (
                              <LoaderCircleIcon className="size-3.5 animate-spin" />
                            ) : (
                              <PlayIcon className="size-3.5 fill-current" />
                            )}
                            Backup Now
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className={`h-8 w-8 p-0 ${
                              job.enabled
                                ? "text-emerald-500 hover:text-emerald-600"
                                : "text-muted-foreground"
                            }`}
                            onClick={() =>
                              handleToggleEnabled(job.id, job.enabled)
                            }
                            disabled={isToggling}
                            title={job.enabled ? "Disable Job" : "Enable Job"}
                          >
                            {isToggling ? (
                              <LoaderCircleIcon className="size-3.5 animate-spin" />
                            ) : (
                              <PowerIcon className="size-3.5" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                            onClick={() => handleDeleteJob(job.id)}
                            disabled={isDeleting}
                            title="Delete Job"
                          >
                            {isDeleting ? (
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
            {isJobsLoading
              ? "Loading backup jobs…"
              : "No backup jobs configured yet. Click 'Add Backup Job' to get started."}
          </div>
        )}
      </DashboardPanel>

      <OffsiteTargetsPanel />

      {/* Backup History Panel */}
      <BackupHistoryPanel
        history={history}
        isLoading={isHistoryLoading}
        onRefresh={refreshAll}
        hasOffsiteTargets={Boolean(
          offsite?.targets.some((target) => target.enabled)
        )}
      />
    </div>
  );
}
