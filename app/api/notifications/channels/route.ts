import { NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { getPrisma } from "@/lib/db/prisma";
import {
  jsonError,
  parseChannelConfig,
  toChannelView,
} from "@/lib/notifications/channels";
import { createNotificationChannelSchema } from "@/types/notification";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  try {
    const rows = await prisma.notificationChannel.findMany({
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ status: "ok", channels: rows.map(toChannelView) });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to load channels",
      500
    );
  }
}

export async function POST(request: Request) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body", 400);
  }

  const parsed = createNotificationChannelSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues.map((issue) => issue.message),
      400
    );
  }

  const config = parseChannelConfig(parsed.data.type, parsed.data.config);
  if (!config.success) return jsonError(config.errors, 400);

  try {
    const row = await prisma.notificationChannel.create({
      data: {
        name: parsed.data.name,
        type: parsed.data.type,
        config: config.config as object,
        minSeverity: parsed.data.minSeverity,
        sendResolved: parsed.data.sendResolved,
        enabled: parsed.data.enabled,
      },
    });

    await writeAuditLog({
      user: session,
      action: "notification.channel.create",
      target: row.id,
      targetName: row.name,
      success: true,
      message: `Added ${row.type} notification channel '${row.name}'`,
    });

    return NextResponse.json(
      { status: "ok", channel: toChannelView(row) },
      { status: 201 }
    );
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to create channel",
      500
    );
  }
}
