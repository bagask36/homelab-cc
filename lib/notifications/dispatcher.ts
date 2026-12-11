import os from "node:os";

import { getAlerts } from "@/lib/alerts/evaluate";
import { getAlertRules, isRuleMuted } from "@/lib/alerts/rules";
import { getPrisma, isDatabaseConfigured } from "@/lib/db/prisma";
import {
  sendNotification,
  type NotificationMessage,
} from "@/lib/notifications/senders";
import type { Alert, AlertType } from "@/types/alert";

const TICK_MS = 30_000;
const HISTORY_RETENTION_DAYS = 90;
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;

type OpenEvent = {
  id: string;
  severity: "warning" | "critical";
  type: string;
  title: string;
  message: string;
  source: string | null;
  startedAt: Date;
};

const globalForDispatcher = globalThis as unknown as {
  alertDispatcherStarted?: boolean;
};

const pending = new Map<string, number>();
const openEvents = new Map<string, OpenEvent>();
let loadedOpenEvents = false;
let isTicking = false;

export function startAlertDispatcher(): void {
  if (!isDatabaseConfigured() || globalForDispatcher.alertDispatcherStarted) {
    return;
  }
  globalForDispatcher.alertDispatcherStarted = true;

  setTimeout(() => void tick(), 15_000);
  setInterval(() => void tick(), TICK_MS);
  setInterval(() => void pruneHistory(), PRUNE_INTERVAL_MS);
}

async function loadOpenEvents(): Promise<void> {
  const prisma = getPrisma();
  if (!prisma) return;

  const rows = await prisma.alertEvent.findMany({
    where: { resolvedAt: null },
  });
  for (const row of rows) {
    openEvents.set(row.alertKey, {
      id: row.id,
      severity: row.severity === "critical" ? "critical" : "warning",
      type: row.type,
      title: row.title,
      message: row.message,
      source: row.source,
      startedAt: row.startedAt,
    });
  }
  loadedOpenEvents = true;
}

async function tick(): Promise<void> {
  if (isTicking) return;
  isTicking = true;

  try {
    const prisma = getPrisma();
    if (!prisma) return;

    if (!loadedOpenEvents) {
      await loadOpenEvents();
    }

    const response = await getAlerts();
    if (response.status === "unavailable") {
      return;
    }

    const rules = await getAlertRules();
    const now = Date.now();
    const current = new Map<string, Alert>(
      response.alerts.map((alert) => [alert.id, alert])
    );

    for (const alert of response.alerts) {
      const rule = rules[alert.type];
      const muted = isRuleMuted(rule, now);
      const open = openEvents.get(alert.id);

      if (open) {
        if (open.severity === "warning" && alert.severity === "critical") {
          open.severity = "critical";
          open.title = alert.title;
          open.message = alert.message;
          await prisma.alertEvent.update({
            where: { id: open.id },
            data: {
              severity: "critical",
              title: alert.title,
              message: alert.message,
            },
          });
          if (!muted) {
            await notify(
              buildMessage("firing", alert.severity, alert),
              alert.severity,
              false
            );
          }
        }
        continue;
      }

      const firstSeen = pending.get(alert.id) ?? now;
      pending.set(alert.id, firstSeen);

      if (now - firstSeen < rule.forSeconds * 1000) {
        continue;
      }

      pending.delete(alert.id);
      const created = await prisma.alertEvent.create({
        data: {
          alertKey: alert.id,
          type: alert.type,
          severity: alert.severity,
          title: alert.title,
          message: alert.message,
          source: alert.source ?? null,
          startedAt: new Date(firstSeen),
        },
      });
      openEvents.set(alert.id, {
        id: created.id,
        severity: alert.severity,
        type: alert.type,
        title: alert.title,
        message: alert.message,
        source: alert.source ?? null,
        startedAt: created.startedAt,
      });

      if (!muted) {
        const sent = await notify(
          buildMessage("firing", alert.severity, alert, created.startedAt),
          alert.severity,
          false
        );
        if (sent > 0) {
          await prisma.alertEvent.update({
            where: { id: created.id },
            data: { notifiedAt: new Date() },
          });
        }
      }
    }

    for (const key of pending.keys()) {
      if (!current.has(key)) pending.delete(key);
    }

    // A missing alert whose data source failed is unknown, not resolved.
    const unavailable = new Set<string>(response.unavailableTypes ?? []);

    for (const [key, open] of openEvents) {
      if (current.has(key) || unavailable.has(open.type)) continue;

      const resolvedAt = new Date();
      openEvents.delete(key);
      await prisma.alertEvent.update({
        where: { id: open.id },
        data: { resolvedAt },
      });

      const rule = rules[open.type as AlertType];
      if (rule && isRuleMuted(rule, now)) continue;

      await notify(
        {
          kind: "resolved",
          severity: open.severity,
          title: open.title.replace(/ (critical|warning)$/i, ""),
          message: `Recovered: ${open.message}`,
          type: open.type,
          source: open.source,
          hostname: os.hostname(),
          startedAt: open.startedAt.toISOString(),
          resolvedAt: resolvedAt.toISOString(),
        },
        open.severity,
        true
      );
    }
  } catch (error) {
    console.error(
      "[alert-dispatcher] Tick failed:",
      error instanceof Error ? error.message : error
    );
  } finally {
    isTicking = false;
  }
}

function buildMessage(
  kind: "firing",
  severity: "warning" | "critical",
  alert: Alert,
  startedAt?: Date
): NotificationMessage {
  return {
    kind,
    severity,
    title: alert.title,
    message: alert.message,
    type: alert.type,
    source: alert.source,
    hostname: os.hostname(),
    startedAt: startedAt?.toISOString(),
  };
}

/** Sends to every matching channel; returns how many succeeded. */
async function notify(
  message: NotificationMessage,
  severity: "warning" | "critical",
  isResolved: boolean
): Promise<number> {
  const prisma = getPrisma();
  if (!prisma) return 0;

  const channels = await prisma.notificationChannel.findMany({
    where: { enabled: true },
  });

  const targets = channels.filter(
    (channel) =>
      (channel.minSeverity !== "critical" || severity === "critical") &&
      (!isResolved || channel.sendResolved)
  );

  const results = await Promise.allSettled(
    targets.map((channel) =>
      sendNotification({ type: channel.type, config: channel.config }, message)
    )
  );

  let sent = 0;
  await Promise.all(
    results.map((result, index) => {
      const channel = targets[index];
      if (result.status === "fulfilled") {
        sent += 1;
        return prisma.notificationChannel.update({
          where: { id: channel.id },
          data: { lastSentAt: new Date(), lastError: null },
        });
      }
      const reason =
        result.reason instanceof Error
          ? result.reason.message
          : String(result.reason);
      console.error(
        `[alert-dispatcher] Failed to notify '${channel.name}':`,
        reason
      );
      return prisma.notificationChannel.update({
        where: { id: channel.id },
        data: { lastError: reason.slice(0, 500) },
      });
    })
  );

  return sent;
}

async function pruneHistory(): Promise<void> {
  const prisma = getPrisma();
  if (!prisma) return;

  try {
    const cutoff = new Date(
      Date.now() - HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000
    );
    await prisma.alertEvent.deleteMany({
      where: { resolvedAt: { lt: cutoff } },
    });
  } catch (error) {
    console.error(
      "[alert-dispatcher] Failed to prune alert history:",
      error instanceof Error ? error.message : error
    );
  }
}
