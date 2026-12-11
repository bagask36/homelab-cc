"use client";

import { useState } from "react";
import {
  LoaderCircleIcon,
  PlusIcon,
  SendIcon,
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  sendJson,
  useNotificationChannels,
} from "@/hooks/useAlertSettings";
import { formatTimestamp } from "@/lib/monitoring/format";
import {
  channelTypeLabel,
  type NotificationChannelType,
  type NotificationChannelView,
} from "@/types/notification";

type FieldSpec = {
  key: string;
  label: string;
  placeholder?: string;
  secret?: boolean;
  optional?: boolean;
  hint?: string;
};

const CHANNEL_FIELDS: Record<NotificationChannelType, FieldSpec[]> = {
  TELEGRAM: [
    {
      key: "botToken",
      label: "Bot token",
      placeholder: "123456:ABC-DEF…",
      secret: true,
      hint: "Create a bot with @BotFather and paste its token.",
    },
    {
      key: "chatId",
      label: "Chat ID",
      placeholder: "e.g. 123456789",
      hint: "Send a message to your bot, then read chat.id from api.telegram.org/bot<token>/getUpdates.",
    },
  ],
  DISCORD: [
    {
      key: "webhookUrl",
      label: "Webhook URL",
      placeholder: "https://discord.com/api/webhooks/…",
      secret: true,
      hint: "Channel settings → Integrations → Webhooks → New webhook.",
    },
  ],
  NTFY: [
    {
      key: "serverUrl",
      label: "Server URL",
      placeholder: "https://ntfy.sh",
    },
    {
      key: "topic",
      label: "Topic",
      placeholder: "homelab-alerts-x7k2",
      hint: "Subscribe to this topic in the ntfy app. Use a hard-to-guess name on ntfy.sh.",
    },
    {
      key: "token",
      label: "Access token",
      secret: true,
      optional: true,
    },
  ],
  WEBHOOK: [
    {
      key: "url",
      label: "URL",
      placeholder: "https://example.com/hooks/homelab",
      secret: true,
      hint: "Receives a JSON POST for every firing and resolved alert.",
    },
    {
      key: "secret",
      label: "Signing secret",
      secret: true,
      optional: true,
      hint: "Adds an X-Homelab-Signature: sha256=<hmac> header.",
    },
  ],
};

const selectClass =
  "flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

export function NotificationChannelsPanel() {
  const { data, error, isLoading, mutate } = useNotificationChannels();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  async function act(
    channel: NotificationChannelView,
    action: () => Promise<unknown>,
    successText?: string
  ) {
    setBusyId(channel.id);
    try {
      await action();
      if (successText) {
        setFeedback((f) => ({
          ...f,
          [channel.id]: { ok: true, text: successText },
        }));
      }
    } catch (err) {
      setFeedback((f) => ({
        ...f,
        [channel.id]: {
          ok: false,
          text: err instanceof Error ? err.message : "Request failed",
        },
      }));
    } finally {
      setBusyId(null);
      void mutate();
    }
  }

  const channels = data?.channels ?? [];

  return (
    <DashboardPanel
      title="Notification channels"
      description="Where firing and resolved alerts are sent"
    >
      <div className="space-y-4">
        <div className="flex justify-end">
          <AddChannelDialog onCreated={() => void mutate()} />
        </div>

        {error && !data ? (
          <p className="text-sm text-destructive">{error.message}</p>
        ) : channels.length === 0 ? (
          <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 px-4 text-center">
            <p className="text-sm text-muted-foreground">
              {isLoading
                ? "Loading channels…"
                : "No channels yet. Add Telegram, Discord, ntfy or a webhook to get alerts on your phone."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {channels.map((channel) => (
              <li
                key={channel.id}
                className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{channel.name}</p>
                    <Badge variant="outline">
                      {channelTypeLabel(channel.type)}
                    </Badge>
                    <Badge variant="secondary">
                      {channel.minSeverity === "critical"
                        ? "Critical only"
                        : "Warning + critical"}
                    </Badge>
                    {!channel.enabled && (
                      <Badge variant="secondary">Disabled</Badge>
                    )}
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">
                    {channel.target}
                    {channel.lastSentAt &&
                      ` · last sent ${formatTimestamp(channel.lastSentAt)}`}
                  </p>
                  {channel.lastError && (
                    <p className="text-xs text-destructive">
                      Last error: {channel.lastError}
                    </p>
                  )}
                  {feedback[channel.id] && (
                    <p
                      className={
                        feedback[channel.id].ok
                          ? "text-xs text-emerald-500"
                          : "text-xs text-destructive"
                      }
                    >
                      {feedback[channel.id].text}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={channel.enabled}
                      disabled={busyId === channel.id}
                      onChange={(e) =>
                        void act(channel, () =>
                          sendJson(
                            `/api/notifications/channels/${channel.id}`,
                            "PATCH",
                            { enabled: e.target.checked }
                          )
                        )
                      }
                    />
                    Enabled
                  </label>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === channel.id}
                    onClick={() =>
                      void act(
                        channel,
                        () =>
                          sendJson(
                            `/api/notifications/channels/${channel.id}/test`,
                            "POST"
                          ),
                        "Test notification sent"
                      )
                    }
                  >
                    {busyId === channel.id ? (
                      <LoaderCircleIcon className="animate-spin" />
                    ) : (
                      <SendIcon />
                    )}
                    Test
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Delete ${channel.name}`}
                    disabled={busyId === channel.id}
                    onClick={() => {
                      if (!confirm(`Delete channel '${channel.name}'?`)) return;
                      void act(channel, () =>
                        sendJson(
                          `/api/notifications/channels/${channel.id}`,
                          "DELETE"
                        )
                      );
                    }}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </DashboardPanel>
  );
}

function AddChannelDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<NotificationChannelType>("TELEGRAM");
  const [name, setName] = useState("");
  const [config, setConfig] = useState<Record<string, string>>({});
  const [minSeverity, setMinSeverity] = useState<"warning" | "critical">(
    "warning"
  );
  const [sendResolved, setSendResolved] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset(nextType: NotificationChannelType = "TELEGRAM") {
    setType(nextType);
    setName("");
    setConfig(nextType === "NTFY" ? { serverUrl: "https://ntfy.sh" } : {});
    setMinSeverity("warning");
    setSendResolved(true);
    setError(null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await sendJson("/api/notifications/channels", "POST", {
        name: name.trim() || channelTypeLabel(type),
        type,
        config,
        minSeverity,
        sendResolved,
        enabled: true,
      });
      setOpen(false);
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add channel");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm" onClick={() => reset()}>
            <PlusIcon />
            Add channel
          </Button>
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[480px]">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>New notification channel</DialogTitle>
            <DialogDescription>
              Alerts that pass your rules are sent here. Use Test after saving
              to check the setup.
            </DialogDescription>
          </DialogHeader>

          {error && (
            <div className="mx-6 mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {error}
            </div>
          )}

          <div className="grid gap-4 px-6 py-4 text-sm">
            <div className="grid grid-cols-4 gap-2">
              {(Object.keys(CHANNEL_FIELDS) as NotificationChannelType[]).map(
                (option) => (
                  <Button
                    key={option}
                    type="button"
                    size="sm"
                    variant={option === type ? "default" : "outline"}
                    onClick={() => reset(option)}
                  >
                    {channelTypeLabel(option)}
                  </Button>
                )
              )}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="channel-name">Name</Label>
              <Input
                id="channel-name"
                placeholder={`My ${channelTypeLabel(type)}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            {CHANNEL_FIELDS[type].map((field) => (
              <div key={field.key} className="grid gap-1.5">
                <Label htmlFor={`channel-${field.key}`}>
                  {field.label}
                  {field.optional && (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      (optional)
                    </span>
                  )}
                </Label>
                <Input
                  id={`channel-${field.key}`}
                  type={field.secret ? "password" : "text"}
                  autoComplete="off"
                  placeholder={field.placeholder}
                  required={!field.optional}
                  value={config[field.key] ?? ""}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, [field.key]: e.target.value }))
                  }
                />
                {field.hint && (
                  <p className="text-xs text-muted-foreground">{field.hint}</p>
                )}
              </div>
            ))}

            <div className="grid gap-1.5">
              <Label htmlFor="channel-severity">Send</Label>
              <select
                id="channel-severity"
                className={selectClass}
                value={minSeverity}
                onChange={(e) =>
                  setMinSeverity(e.target.value as "warning" | "critical")
                }
              >
                <option value="warning">Warnings and critical alerts</option>
                <option value="critical">Critical alerts only</option>
              </select>
            </div>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={sendResolved}
                onChange={(e) => setSendResolved(e.target.checked)}
              />
              Also notify when an alert is resolved
            </label>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving && <LoaderCircleIcon className="animate-spin" />}
              Save channel
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
