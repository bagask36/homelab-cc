"use client";

import { useState } from "react";
import {
  CloudIcon,
  FolderIcon,
  LoaderCircleIcon,
  PencilIcon,
  PlugZapIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";

import { DashboardPanel } from "@/components/dashboard/panel";
import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import { sendJson } from "@/hooks/useAlertSettings";
import { useOffsiteTargets } from "@/hooks/useBackups";
import { formatBytesCompact } from "@/lib/monitoring/format";
import type { OffsiteTargetType, OffsiteTargetView } from "@/types/offsite";

type FieldSpec = {
  key: string;
  label: string;
  placeholder?: string;
  secret?: boolean;
  optional?: boolean;
  hint?: string;
};

const TARGET_FIELDS: Record<OffsiteTargetType, FieldSpec[]> = {
  S3: [
    {
      key: "endpoint",
      label: "Endpoint",
      placeholder: "https://s3.us-west-004.backblazeb2.com",
      optional: true,
      hint: "Leave empty for AWS. Needed for Backblaze B2, Cloudflare R2, MinIO, Wasabi.",
    },
    { key: "region", label: "Region", placeholder: "us-east-1", hint: "Use auto for Cloudflare R2." },
    { key: "bucket", label: "Bucket", placeholder: "homelab-backups" },
    {
      key: "prefix",
      label: "Folder prefix",
      placeholder: "homelab-cc",
      optional: true,
    },
    { key: "accessKeyId", label: "Access key ID" },
    { key: "secretAccessKey", label: "Secret access key", secret: true },
  ],
  LOCAL: [
    {
      key: "path",
      label: "Folder",
      placeholder: "/mnt/nas/homelab-backups",
      hint: "An absolute path inside the container, e.g. a NAS share you mount as a volume.",
    },
  ],
};

const TYPE_LABEL: Record<OffsiteTargetType, string> = {
  S3: "S3-compatible",
  LOCAL: "Folder / NAS",
};

export function OffsiteTargetsPanel() {
  const { data, error, isLoading, mutate } = useOffsiteTargets();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<OffsiteTargetView | "new" | null>(null);
  const [feedback, setFeedback] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  async function act(
    target: OffsiteTargetView,
    action: () => Promise<unknown>,
    successText?: string
  ) {
    setBusyId(target.id);
    try {
      await action();
      if (successText) {
        setFeedback((f) => ({ ...f, [target.id]: { ok: true, text: successText } }));
      }
    } catch (err) {
      setFeedback((f) => ({
        ...f,
        [target.id]: {
          ok: false,
          text: err instanceof Error ? err.message : "Request failed",
        },
      }));
    } finally {
      setBusyId(null);
      void mutate();
    }
  }

  const targets = data?.targets ?? [];

  return (
    <DashboardPanel
      title="Offsite copies"
      description="Every successful backup is also copied to these targets"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            Copies outlive local retention and can be restored directly.
          </p>
          <Button size="sm" onClick={() => setEditing("new")}>
            <PlusIcon />
            Add target
          </Button>
        </div>

        {error && !data ? (
          <p className="text-sm text-destructive">{error.message}</p>
        ) : targets.length === 0 ? (
          <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 px-4 text-center">
            <p className="text-sm text-muted-foreground">
              {isLoading
                ? "Loading targets…"
                : "No offsite target yet. Add an S3 bucket (Backblaze B2, R2, MinIO, AWS) or a NAS folder."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {targets.map((target) => {
              const Icon = target.type === "S3" ? CloudIcon : FolderIcon;
              return (
                <li
                  key={target.id}
                  className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex min-w-0 gap-3">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-chart-2/12 text-chart-2">
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{target.name}</p>
                        <Badge variant="outline">{TYPE_LABEL[target.type]}</Badge>
                        <Badge variant="secondary">
                          {target.retentionDays
                            ? `Keep ${target.retentionDays} days`
                            : "Keep forever"}
                        </Badge>
                        {!target.enabled && <Badge variant="secondary">Disabled</Badge>}
                      </div>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {target.destination} · {target.stats.stored} stored
                        {target.stats.bytes > 0 &&
                          ` (${formatBytesCompact(target.stats.bytes)})`}
                        {target.stats.failed > 0 && ` · ${target.stats.failed} failed`}
                      </p>
                      {target.lastError && !feedback[target.id] && (
                        <p className="text-xs text-destructive">
                          Last error: {target.lastError}
                        </p>
                      )}
                      {feedback[target.id] && (
                        <p
                          className={
                            feedback[target.id].ok
                              ? "text-xs text-chart-1"
                              : "text-xs text-destructive"
                          }
                        >
                          {feedback[target.id].text}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={target.enabled}
                        disabled={busyId === target.id}
                        onChange={(e) =>
                          void act(target, () =>
                            sendJson(`/api/backups/offsite/targets/${target.id}`, "PATCH", {
                              enabled: e.target.checked,
                            })
                          )
                        }
                      />
                      Enabled
                    </label>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === target.id}
                      onClick={() =>
                        void act(
                          target,
                          () =>
                            sendJson(
                              `/api/backups/offsite/targets/${target.id}/test`,
                              "POST"
                            ),
                          "Connection works: test file written and deleted"
                        )
                      }
                    >
                      {busyId === target.id ? (
                        <LoaderCircleIcon className="animate-spin" />
                      ) : (
                        <PlugZapIcon />
                      )}
                      Test
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Edit ${target.name}`}
                      disabled={busyId === target.id}
                      onClick={() => setEditing(target)}
                    >
                      <PencilIcon />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Delete ${target.name}`}
                      disabled={busyId === target.id}
                      onClick={() => {
                        if (
                          !confirm(
                            `Delete target '${target.name}'? Files already stored there are kept.`
                          )
                        )
                          return;
                        void act(target, () =>
                          sendJson(`/api/backups/offsite/targets/${target.id}`, "DELETE")
                        );
                      }}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {editing && (
        <TargetDialog
          key={editing === "new" ? "new" : editing.id}
          target={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void mutate();
          }}
        />
      )}
    </DashboardPanel>
  );
}

function initialConfig(target: OffsiteTargetView | null, type: OffsiteTargetType) {
  if (target) {
    return Object.fromEntries(
      Object.entries(target.config)
        .filter(([, value]) => typeof value === "string")
        .map(([key, value]) => [key, value as string])
    );
  }
  return type === "S3" ? { region: "us-east-1", prefix: "homelab-cc" } : {};
}

function TargetDialog({
  target,
  onClose,
  onSaved,
}: {
  target: OffsiteTargetView | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [type, setType] = useState<OffsiteTargetType>(target?.type ?? "S3");
  const [name, setName] = useState(target?.name ?? "");
  const [config, setConfig] = useState<Record<string, string>>(() =>
    initialConfig(target, target?.type ?? "S3")
  );
  const [forcePathStyle, setForcePathStyle] = useState(
    target ? target.config.forcePathStyle !== false : true
  );
  const [keepForever, setKeepForever] = useState(target ? target.retentionDays === null : true);
  const [retentionDays, setRetentionDays] = useState(String(target?.retentionDays ?? 30));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      name: name.trim() || TYPE_LABEL[type],
      config: type === "S3" ? { ...config, forcePathStyle } : config,
      retentionDays: keepForever ? null : Number(retentionDays),
    };
    try {
      if (target) {
        await sendJson(`/api/backups/offsite/targets/${target.id}`, "PATCH", payload);
      } else {
        await sendJson("/api/backups/offsite/targets", "POST", {
          ...payload,
          type,
          enabled: true,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save target");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[500px]">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{target ? `Edit ${target.name}` : "New offsite target"}</DialogTitle>
            <DialogDescription>
              Backups are copied here after each successful run. Use Test after
              saving to check access.
            </DialogDescription>
          </DialogHeader>

          {error && (
            <div className="mx-6 mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {error}
            </div>
          )}

          <div className="grid gap-4 px-6 py-4 text-sm">
            {!target && (
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(TARGET_FIELDS) as OffsiteTargetType[]).map((option) => (
                  <Button
                    key={option}
                    type="button"
                    size="sm"
                    variant={option === type ? "default" : "outline"}
                    onClick={() => {
                      setType(option);
                      setConfig(initialConfig(null, option));
                      setError(null);
                    }}
                  >
                    {TYPE_LABEL[option]}
                  </Button>
                ))}
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor="target-name">Name</Label>
              <Input
                id="target-name"
                placeholder={type === "S3" ? "Backblaze B2" : "NAS"}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            {TARGET_FIELDS[type].map((field) => {
              const keepsSecret = field.secret && target?.hasSecret;
              return (
                <div key={field.key} className="grid gap-1.5">
                  <Label htmlFor={`target-${field.key}`}>
                    {field.label}
                    {(field.optional || keepsSecret) && (
                      <span className="font-normal text-muted-foreground">
                        {keepsSecret ? " (leave empty to keep)" : " (optional)"}
                      </span>
                    )}
                  </Label>
                  <Input
                    id={`target-${field.key}`}
                    type={field.secret ? "password" : "text"}
                    autoComplete="off"
                    placeholder={keepsSecret ? "••••••••" : field.placeholder}
                    required={!field.optional && !keepsSecret}
                    value={config[field.key] ?? ""}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, [field.key]: e.target.value }))
                    }
                  />
                  {field.hint && (
                    <p className="text-xs text-muted-foreground">{field.hint}</p>
                  )}
                </div>
              );
            })}

            {type === "S3" && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={forcePathStyle}
                  onChange={(e) => setForcePathStyle(e.target.checked)}
                />
                Path-style URLs (needed for MinIO; fine for B2 and R2)
              </label>
            )}

            <div className="grid gap-2">
              <Label>Keep copies</Label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    className="accent-primary"
                    checked={keepForever}
                    onChange={() => setKeepForever(true)}
                  />
                  Forever
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    className="accent-primary"
                    checked={!keepForever}
                    onChange={() => setKeepForever(false)}
                  />
                  For
                  <Input
                    type="number"
                    min={1}
                    max={3650}
                    className="h-8 w-20"
                    disabled={keepForever}
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(e.target.value)}
                  />
                  days
                </label>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <LoaderCircleIcon className="animate-spin" />}
              {target ? "Save changes" : "Save target"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
