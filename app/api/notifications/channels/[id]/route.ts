import { NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { getPrisma } from "@/lib/db/prisma";
import {
  jsonError,
  parseChannelConfig,
  toChannelView,
} from "@/lib/notifications/channels";
import { updateNotificationChannelSchema } from "@/types/notification";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body", 400);
  }

  const parsed = updateNotificationChannelSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues.map((issue) => issue.message),
      400
    );
  }

  try {
    const existing = await prisma.notificationChannel.findUnique({
      where: { id },
    });
    if (!existing) return jsonError("Channel not found", 404);

    const { config: incomingConfig, ...rest } = parsed.data;
    let config: Record<string, unknown> | undefined;
    if (incomingConfig) {
      const result = parseChannelConfig(
        existing.type,
        incomingConfig,
        existing.config
      );
      if (!result.success) return jsonError(result.errors, 400);
      config = result.config;
    }

    const row = await prisma.notificationChannel.update({
      where: { id },
      data: { ...rest, ...(config ? { config: config as object } : {}) },
    });

    await writeAuditLog({
      user: session,
      action: "notification.channel.update",
      target: row.id,
      targetName: row.name,
      success: true,
      message: `Updated notification channel '${row.name}'`,
    });

    return NextResponse.json({ status: "ok", channel: toChannelView(row) });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to update channel",
      500
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  const { id } = await context.params;

  try {
    const existing = await prisma.notificationChannel.findUnique({
      where: { id },
    });
    if (!existing) return jsonError("Channel not found", 404);

    await prisma.notificationChannel.delete({ where: { id } });

    await writeAuditLog({
      user: session,
      action: "notification.channel.delete",
      target: existing.id,
      targetName: existing.name,
      success: true,
      message: `Deleted notification channel '${existing.name}'`,
    });

    return NextResponse.json({ status: "ok" });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to delete channel",
      500
    );
  }
}
