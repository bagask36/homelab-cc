import { createHmac } from "node:crypto";

import {
  channelConfigSchemas,
  type NotificationChannelType,
} from "@/types/notification";

const SEND_TIMEOUT_MS = 10_000;

export type NotificationKind = "firing" | "resolved" | "test";

export type NotificationMessage = {
  kind: NotificationKind;
  severity: "warning" | "critical";
  title: string;
  message: string;
  type?: string;
  source?: string | null;
  hostname: string;
  startedAt?: string;
  resolvedAt?: string;
};

export type ChannelTarget = {
  type: NotificationChannelType;
  config: unknown;
};

const KIND_PREFIX: Record<NotificationKind, string> = {
  firing: "🔥 FIRING",
  resolved: "✅ RESOLVED",
  test: "🔔 TEST",
};

function headline(msg: NotificationMessage): string {
  if (msg.kind === "resolved") return `${KIND_PREFIX.resolved} · ${msg.title}`;
  if (msg.kind === "test") return `${KIND_PREFIX.test} · ${msg.title}`;
  return `${KIND_PREFIX.firing} [${msg.severity.toUpperCase()}] · ${msg.title}`;
}

function detailLines(msg: NotificationMessage): string[] {
  const lines = [msg.message];
  if (msg.source) lines.push(`Source: ${msg.source}`);
  lines.push(`Host: ${msg.hostname}`);
  if (msg.kind === "resolved" && msg.startedAt && msg.resolvedAt) {
    lines.push(
      `Duration: ${formatDuration(
        new Date(msg.resolvedAt).getTime() - new Date(msg.startedAt).getTime()
      )}`
    );
  }
  return lines;
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function post(
  url: string,
  body: string,
  headers: Record<string, string>
): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ""}`
    );
  }
}

export async function sendNotification(
  channel: ChannelTarget,
  msg: NotificationMessage
): Promise<void> {
  switch (channel.type) {
    case "TELEGRAM": {
      const config = channelConfigSchemas.TELEGRAM.parse(channel.config);
      const text = [
        `<b>${escapeHtml(headline(msg))}</b>`,
        ...detailLines(msg).map(escapeHtml),
      ].join("\n");
      await post(
        `https://api.telegram.org/bot${config.botToken}/sendMessage`,
        JSON.stringify({
          chat_id: config.chatId,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
        { "Content-Type": "application/json" }
      );
      return;
    }
    case "DISCORD": {
      const config = channelConfigSchemas.DISCORD.parse(channel.config);
      const color =
        msg.kind === "resolved"
          ? 0x2dd4bf
          : msg.kind === "test"
            ? 0x818cf8
            : msg.severity === "critical"
              ? 0xf43f5e
              : 0xf59e0b;
      await post(
        config.webhookUrl,
        JSON.stringify({
          username: "Homelab CC",
          embeds: [
            {
              title: headline(msg),
              description: detailLines(msg).join("\n"),
              color,
              timestamp: new Date().toISOString(),
            },
          ],
        }),
        { "Content-Type": "application/json" }
      );
      return;
    }
    case "NTFY": {
      const config = channelConfigSchemas.NTFY.parse(channel.config);
      const headers: Record<string, string> = {
        // Header values must be ASCII, so the title stays emoji-free.
        Title: `${msg.kind.toUpperCase()} ${msg.title}`.replace(/[^\x20-\x7E]/g, ""),
        Priority:
          msg.kind === "firing" && msg.severity === "critical" ? "5" : "3",
        Tags:
          msg.kind === "resolved"
            ? "white_check_mark"
            : msg.kind === "test"
              ? "bell"
              : msg.severity === "critical"
                ? "rotating_light"
                : "warning",
      };
      if (config.token) headers.Authorization = `Bearer ${config.token}`;
      await post(
        `${config.serverUrl.replace(/\/+$/, "")}/${config.topic}`,
        detailLines(msg).join("\n"),
        headers
      );
      return;
    }
    case "WEBHOOK": {
      const config = channelConfigSchemas.WEBHOOK.parse(channel.config);
      const body = JSON.stringify({
        event: msg.kind,
        severity: msg.severity,
        title: msg.title,
        message: msg.message,
        type: msg.type ?? null,
        source: msg.source ?? null,
        hostname: msg.hostname,
        startedAt: msg.startedAt ?? null,
        resolvedAt: msg.resolvedAt ?? null,
        sentAt: new Date().toISOString(),
      });
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (config.secret) {
        headers["X-Homelab-Signature"] = `sha256=${createHmac(
          "sha256",
          config.secret
        )
          .update(body)
          .digest("hex")}`;
      }
      await post(config.url, body, headers);
      return;
    }
  }
}

/** Short, secret-free description of where a channel sends to. */
export function describeChannelTarget(channel: ChannelTarget): string {
  const parsed = channelConfigSchemas[channel.type].safeParse(channel.config);
  if (!parsed.success) return "Invalid configuration";

  switch (channel.type) {
    case "TELEGRAM":
      return `Chat ${(parsed.data as { chatId: string }).chatId}`;
    case "DISCORD":
      return "Discord webhook";
    case "NTFY": {
      const data = parsed.data as { serverUrl: string; topic: string };
      return `${new URL(data.serverUrl).host}/${data.topic}`;
    }
    case "WEBHOOK":
      return new URL((parsed.data as { url: string }).url).host;
  }
}
