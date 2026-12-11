import { NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import {
  parseOffsiteConfig,
  toTargetView,
  type TargetStats,
} from "@/lib/backup/offsite/targets";
import { getPrisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/notifications/channels";
import { createOffsiteTargetSchema } from "@/types/offsite";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  try {
    const [rows, grouped] = await Promise.all([
      prisma.offsiteTarget.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.backupUpload.groupBy({
        by: ["targetId", "status"],
        _count: { _all: true },
        _sum: { sizeBytes: true },
      }),
    ]);

    const stats = new Map<string, TargetStats>();
    for (const group of grouped) {
      const entry = stats.get(group.targetId) ?? { stored: 0, failed: 0, bytes: 0 };
      if (group.status === "SUCCESS") {
        entry.stored += group._count._all;
        entry.bytes += group._sum.sizeBytes ?? 0;
      } else if (group.status === "FAILED") {
        entry.failed += group._count._all;
      }
      stats.set(group.targetId, entry);
    }

    return NextResponse.json({
      status: "ok",
      targets: rows.map((row) => toTargetView(row, stats.get(row.id))),
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to load offsite targets",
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

  const parsed = createOffsiteTargetSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues.map((issue) => issue.message), 400);
  }

  const config = parseOffsiteConfig(parsed.data.type, parsed.data.config);
  if (!config.success) return jsonError(config.errors, 400);

  try {
    const row = await prisma.offsiteTarget.create({
      data: {
        name: parsed.data.name,
        type: parsed.data.type,
        config: config.config as object,
        enabled: parsed.data.enabled,
        retentionDays: parsed.data.retentionDays,
      },
    });

    await writeAuditLog({
      user: session,
      action: "offsite.target.create",
      target: row.id,
      targetName: row.name,
      success: true,
      message: `Added ${row.type} offsite target '${row.name}'`,
    });

    return NextResponse.json(
      { status: "ok", target: toTargetView(row) },
      { status: 201 }
    );
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to create target",
      500
    );
  }
}
