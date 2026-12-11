import { NextResponse } from "next/server";

import { describeChannelTarget } from "@/lib/notifications/senders";
import {
  channelConfigSchemas,
  type NotificationChannelType,
  type NotificationChannelView,
} from "@/types/notification";

type ChannelRow = {
  id: string;
  name: string;
  type: NotificationChannelType;
  config: unknown;
  minSeverity: string;
  sendResolved: boolean;
  enabled: boolean;
  lastSentAt: Date | null;
  lastError: string | null;
  createdAt: Date;
};

export function toChannelView(row: ChannelRow): NotificationChannelView {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    target: describeChannelTarget({ type: row.type, config: row.config }),
    minSeverity: row.minSeverity === "critical" ? "critical" : "warning",
    sendResolved: row.sendResolved,
    enabled: row.enabled,
    lastSentAt: row.lastSentAt?.toISOString() ?? null,
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Validates a channel config. Blank values in `incoming` keep the value from
 * `existing`, so secrets never have to be sent back to the browser.
 */
export function parseChannelConfig(
  type: NotificationChannelType,
  incoming: Record<string, unknown>,
  existing?: unknown
):
  | { success: true; config: Record<string, unknown> }
  | { success: false; errors: string[] } {
  const merged: Record<string, unknown> = {
    ...(existing && typeof existing === "object"
      ? (existing as Record<string, unknown>)
      : {}),
  };

  for (const [key, value] of Object.entries(incoming)) {
    if (typeof value === "string" && value.trim() === "") {
      if (!existing) delete merged[key];
      continue;
    }
    merged[key] = value;
  }

  const parsed = channelConfigSchemas[type].safeParse(merged);
  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.issues.map((issue) =>
        issue.path.length > 0
          ? `${issue.path.join(".")}: ${issue.message}`
          : issue.message
      ),
    };
  }

  return { success: true, config: parsed.data as Record<string, unknown> };
}

export function jsonError(message: string | string[], status: number) {
  return NextResponse.json(
    {
      status: "unavailable",
      errors: Array.isArray(message) ? message : [message],
    },
    { status }
  );
}
