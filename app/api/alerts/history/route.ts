import { NextResponse } from "next/server";

import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { getPrisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/notifications/channels";
import type { AlertEventView } from "@/types/notification";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  const takeParam = Number(new URL(request.url).searchParams.get("take"));
  const take = Number.isFinite(takeParam)
    ? Math.min(Math.max(Math.trunc(takeParam), 1), 200)
    : 50;

  try {
    const rows = await prisma.alertEvent.findMany({
      orderBy: { startedAt: "desc" },
      take,
    });

    const events: AlertEventView[] = rows.map((row) => ({
      id: row.id,
      alertKey: row.alertKey,
      type: row.type,
      severity: row.severity,
      title: row.title,
      message: row.message,
      source: row.source,
      startedAt: row.startedAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      notifiedAt: row.notifiedAt?.toISOString() ?? null,
    }));

    return NextResponse.json({ status: "ok", events });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to load alert history",
      500
    );
  }
}
