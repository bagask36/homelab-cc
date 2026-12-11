import os from "node:os";

import { NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { getPrisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/notifications/channels";
import { sendNotification } from "@/lib/notifications/senders";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(_request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  const { id } = await context.params;
  const channel = await prisma.notificationChannel.findUnique({
    where: { id },
  });
  if (!channel) return jsonError("Channel not found", 404);

  try {
    await sendNotification(
      { type: channel.type, config: channel.config },
      {
        kind: "test",
        severity: "warning",
        title: "Test notification",
        message: `Notifications from Homelab Command Center reach '${channel.name}'.`,
        hostname: os.hostname(),
      }
    );
    await prisma.notificationChannel.update({
      where: { id },
      data: { lastSentAt: new Date(), lastError: null },
    });
    await writeAuditLog({
      user: session,
      action: "notification.channel.test",
      target: channel.id,
      targetName: channel.name,
      success: true,
      message: `Sent test notification to '${channel.name}'`,
    });
    return NextResponse.json({ status: "ok" });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to send notification";
    await prisma.notificationChannel.update({
      where: { id },
      data: { lastError: message.slice(0, 500) },
    });
    await writeAuditLog({
      user: session,
      action: "notification.channel.test",
      target: channel.id,
      targetName: channel.name,
      success: false,
      message,
    });
    return jsonError(message, 502);
  }
}
