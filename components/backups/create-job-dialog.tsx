"use client";

import { useState } from "react";
import { LoaderCircleIcon, PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDocker } from "@/hooks/useDocker";
import type { BackupType, DatabaseType } from "@/lib/backup/types";

type CreateJobDialogProps = {
  onCreated: () => void;
};

export function CreateJobDialog({ onCreated }: CreateJobDialogProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: dockerData } = useDocker();
  const containers = dockerData?.containers ?? [];

  const [name, setName] = useState("");
  const [containerName, setContainerName] = useState("");
  const [backupType, setBackupType] = useState<BackupType>("FULL");

  // Database options
  const [databaseType, setDatabaseType] = useState<DatabaseType>("POSTGRES");
  const [dbContainerName, setDbContainerName] = useState("");
  const [dbUser, setDbUser] = useState("");
  const [dbName, setDbName] = useState("");
  const [dbPassword, setDbPassword] = useState("");

  // Files options
  const [filePath, setFilePath] = useState("");

  // Schedule & Retention
  const [cronSchedule, setCronSchedule] = useState("0 2 * * *");
  const [retentionDays, setRetentionDays] = useState(7);

  function resetForm() {
    setName("");
    setContainerName(containers[0]?.name ?? "");
    setBackupType("FULL");
    setDatabaseType("POSTGRES");
    setDbContainerName("");
    setDbUser("");
    setDbName("");
    setDbPassword("");
    setFilePath("");
    setCronSchedule("0 2 * * *");
    setRetentionDays(7);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const selectedContainer = containers.find((c) => c.name === containerName);

    try {
      const payload = {
        name: name.trim(),
        containerId: selectedContainer?.id ?? null,
        containerName: containerName.trim(),
        backupType,
        databaseType: backupType === "FILES" ? "NONE" : databaseType,
        dbContainerName: dbContainerName.trim() || containerName.trim(),
        dbUser: dbUser.trim() || null,
        dbName: dbName.trim() || null,
        dbPassword: dbPassword || null,
        filePath: backupType === "DATABASE" ? null : filePath.trim() || null,
        cronSchedule: cronSchedule.trim(),
        retentionDays: Number(retentionDays) || 7,
        enabled: true,
      };

      const response = await fetch("/api/backups/jobs", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.errors?.[0] || "Failed to create backup job");
      }

      setOpen(false);
      resetForm();
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create job");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button onClick={() => resetForm()} size="sm" className="gap-1.5">
            <PlusIcon className="size-4" />
            Add Backup Job
          </Button>
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[540px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>New Backup Job</DialogTitle>
            <DialogDescription>
              Configure automated backups for container databases and attachment
              files with automatic retention.
            </DialogDescription>
          </DialogHeader>

          {error && (
            <div className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {error}
            </div>
          )}

          <div className="grid gap-4 py-4 text-sm">
            <div className="grid gap-1.5">
              <Label htmlFor="job-name">Job / App Name</Label>
              <Input
                id="job-name"
                placeholder="e.g. Nextcloud, Ghost Blog, OpenWebUI"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="container-select">Target Container</Label>
              <select
                id="container-select"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={containerName}
                onChange={(e) => {
                  setContainerName(e.target.value);
                  if (!name) {
                    setName(e.target.value);
                  }
                }}
                required
              >
                <option value="" disabled>
                  Select a container...
                </option>
                {containers.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.image}) - {c.state}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-1.5">
              <Label>Backup Scope</Label>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  type="button"
                  variant={backupType === "FULL" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setBackupType("FULL")}
                >
                  Full (DB + Files)
                </Button>
                <Button
                  type="button"
                  variant={backupType === "DATABASE" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setBackupType("DATABASE")}
                >
                  Database Only
                </Button>
                <Button
                  type="button"
                  variant={backupType === "FILES" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setBackupType("FILES")}
                >
                  Files Only
                </Button>
              </div>
            </div>

            {/* Database Section */}
            {backupType !== "FILES" && (
              <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
                <p className="font-medium text-xs text-foreground uppercase tracking-wider">
                  Database Configuration
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="db-type">Engine</Label>
                    <select
                      id="db-type"
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      value={databaseType}
                      onChange={(e) =>
                        setDatabaseType(e.target.value as DatabaseType)
                      }
                    >
                      <option value="POSTGRES">PostgreSQL</option>
                      <option value="MYSQL">MySQL / MariaDB</option>
                      <option value="MONGODB">MongoDB</option>
                      <option value="SQLITE">SQLite</option>
                    </select>
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor="db-container">DB Container (optional)</Label>
                    <Input
                      id="db-container"
                      placeholder="Leave empty if same container"
                      value={dbContainerName}
                      onChange={(e) => setDbContainerName(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="db-user">DB User</Label>
                    <Input
                      id="db-user"
                      placeholder={databaseType === "POSTGRES" ? "postgres" : "root"}
                      value={dbUser}
                      onChange={(e) => setDbUser(e.target.value)}
                    />
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor="db-name">DB Name / Path</Label>
                    <Input
                      id="db-name"
                      placeholder="e.g. app_db"
                      value={dbName}
                      onChange={(e) => setDbName(e.target.value)}
                    />
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor="db-pass">Password</Label>
                    <Input
                      id="db-pass"
                      type="password"
                      placeholder="••••••••"
                      value={dbPassword}
                      onChange={(e) => setDbPassword(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Files Section */}
            {backupType !== "DATABASE" && (
              <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
                <p className="font-medium text-xs text-foreground uppercase tracking-wider">
                  Attachment / File Paths
                </p>
                <div className="grid gap-1.5">
                  <Label htmlFor="file-path">
                    Container Path (Volume or Mount)
                  </Label>
                  <Input
                    id="file-path"
                    placeholder="e.g. /var/www/uploads or /data/media"
                    value={filePath}
                    onChange={(e) => setFilePath(e.target.value)}
                    required={backupType === "FILES"}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Path inside the container where persistent files/attachments
                    reside.
                  </p>
                </div>
              </div>
            )}

            {/* Schedule & Retention */}
            <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
              <p className="font-medium text-xs text-foreground uppercase tracking-wider">
                Schedule & Auto-Retention
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="cron-schedule">Cron Schedule</Label>
                  <Input
                    id="cron-schedule"
                    value={cronSchedule}
                    onChange={(e) => setCronSchedule(e.target.value)}
                    placeholder="0 2 * * *"
                    required
                  />
                  <div className="flex gap-1 pt-1">
                    <button
                      type="button"
                      className="text-[10px] text-primary hover:underline"
                      onClick={() => setCronSchedule("0 2 * * *")}
                    >
                      Daily (02:00)
                    </button>
                    <span className="text-[10px] text-muted-foreground">•</span>
                    <button
                      type="button"
                      className="text-[10px] text-primary hover:underline"
                      onClick={() => setCronSchedule("0 0 * * 0")}
                    >
                      Weekly (Sun)
                    </button>
                    <span className="text-[10px] text-muted-foreground">•</span>
                    <button
                      type="button"
                      className="text-[10px] text-primary hover:underline"
                      onClick={() => setCronSchedule("0 */12 * * *")}
                    >
                      Every 12h
                    </button>
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="retention">Retention Period</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="retention"
                      type="number"
                      min={1}
                      max={365}
                      value={retentionDays}
                      onChange={(e) =>
                        setRetentionDays(parseInt(e.target.value, 10) || 7)
                      }
                      required
                    />
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      days (auto-clean)
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Backups older than this will be automatically deleted.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading} className="gap-1.5">
              {loading && <LoaderCircleIcon className="size-4 animate-spin" />}
              Save Backup Job
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
