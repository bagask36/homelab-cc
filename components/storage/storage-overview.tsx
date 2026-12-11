"use client";

import { useState } from "react";
import { DashboardPanel } from "@/components/dashboard/panel";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { Button } from "@/components/ui/button";
import { useStorage } from "@/hooks/useStorage";
import {
  formatBytesCompact,
  formatPercent,
  formatStorageSummary,
  formatTimestamp,
} from "@/lib/monitoring/format";
import { cn } from "@/lib/utils";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FolderTreeIcon,
  HardDriveIcon,
  SlidersIcon,
} from "lucide-react";
import { DirectoryExplorer } from "./directory-explorer";
import { VolumeAdjustDialog } from "./volume-adjust-dialog";

export function StorageOverview() {
  const { data, error, isLoading } = useStorage();
  const [selectedMount, setSelectedMount] = useState<string | null>("/");
  const [adjustDialogOpen, setAdjustDialogOpen] = useState(false);

  const hasLvm = data?.filesystems?.some((fs) => fs.fs.includes("/dev/mapper/"));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Storage</h2>
          <p className="text-sm text-muted-foreground">
            Disk usage, folder breakdown, and volume management
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAdjustDialogOpen(true)}
            className="gap-1.5"
          >
            <SlidersIcon className="size-4 text-primary" />
            <span>Adjust Volume</span>
          </Button>
        </div>
      </div>

      <VolumeAdjustDialog
        open={adjustDialogOpen}
        onOpenChange={setAdjustDialogOpen}
      />

      {error && !data && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Unable to load storage metrics. {error.message}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <SummaryCard
          title="Total Usage"
          tone="sky"
          percent={data?.summary?.usagePercent}
          value={
            isLoading && !data
              ? "…"
              : formatPercent(data?.summary?.usagePercent)
          }
          subtitle={formatStorageSummary(data?.summary)}
          icon={HardDriveIcon}
        />
        <SummaryCard
          title="Primary Mount"
          tone="indigo"
          value={
            isLoading && !data
              ? "…"
              : formatPercent(data?.primary?.usagePercent)
          }
          subtitle={data?.primary?.mount ?? "—"}
          icon={HardDriveIcon}
        />
        <SummaryCard
          title="Filesystems"
          tone="teal"
          value={
            isLoading && !data
              ? "…"
              : String(data?.filesystems?.length ?? "—")
          }
          subtitle={`Updated ${formatTimestamp(data?.timestamp)}`}
          icon={HardDriveIcon}
        />
      </section>

      <DashboardPanel
        title="Filesystems"
        description="Usage by mount point · Click 'Inspect' to explore nested folder breakdown"
      >
        {data?.filesystems && data.filesystems.length > 0 ? (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {data.filesystems.map((filesystem) => {
              const isSelected = selectedMount === filesystem.mount;
              const isLvmFs = filesystem.fs.includes("/dev/mapper/");

              return (
                <li
                  key={`${filesystem.fs}-${filesystem.mount}`}
                  className={cn(
                    "px-4 py-4 transition-colors",
                    isSelected ? "bg-muted/30" : "hover:bg-muted/10"
                  )}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">
                          {filesystem.mount}
                        </p>
                        {isLvmFs && (
                          <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary">
                            LVM
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {filesystem.fs} · {filesystem.type}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 sm:w-80 sm:flex-row sm:items-center sm:gap-4">
                      <div className="flex-1">
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">
                            {formatBytesCompact(filesystem.used)} /{" "}
                            {formatBytesCompact(filesystem.size)}
                          </span>
                          <span
                            className={cn(
                              "font-medium",
                              filesystem.usagePercent >= 90 && "text-destructive font-semibold"
                            )}
                          >
                            {formatPercent(filesystem.usagePercent)}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn(
                              "h-full rounded-full bg-primary transition-all",
                              filesystem.usagePercent >= 90 && "bg-destructive",
                              filesystem.usagePercent >= 75 &&
                                filesystem.usagePercent < 90 &&
                                "bg-amber-500"
                            )}
                            style={{
                              width: `${Math.min(filesystem.usagePercent, 100)}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-1 self-end sm:self-auto">
                        <Button
                          variant={isSelected ? "secondary" : "outline"}
                          size="xs"
                          onClick={() =>
                            setSelectedMount(isSelected ? null : filesystem.mount)
                          }
                          className="gap-1 text-xs"
                        >
                          <FolderTreeIcon className="size-3.5 text-primary" />
                          <span>{isSelected ? "Hide" : "Inspect"}</span>
                          {isSelected ? (
                            <ChevronDownIcon className="size-3 text-muted-foreground" />
                          ) : (
                            <ChevronRightIcon className="size-3 text-muted-foreground" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20">
            <p className="text-xs text-muted-foreground">
              {isLoading ? "Loading storage data…" : "No filesystem data available"}
            </p>
          </div>
        )}
      </DashboardPanel>

      {/* Nested Directory Explorer */}
      {selectedMount && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderTreeIcon className="size-5 text-primary" />
              <h3 className="text-base font-semibold tracking-tight">
                Folder Breakdown:{" "}
                <span className="font-mono text-primary">{selectedMount}</span>
              </h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Click folders to drill down or expand nested sub-directories
            </p>
          </div>

          <DirectoryExplorer
            key={selectedMount}
            mount={selectedMount}
            onClose={() => setSelectedMount(null)}
          />
        </section>
      )}
    </div>
  );
}

