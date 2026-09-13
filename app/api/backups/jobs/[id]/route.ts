import { NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { calculateNextRun } from "@/lib/backup/scheduler";
import { updateBackupJobSchema } from "@/lib/backup/types";
import { getPrisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PUT(request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) {
    return session;
  }

  const { id } = await context.params;

  const prisma = getPrisma();
  if (!prisma) {
    return NextResponse.json(
      { status: "unavailable", errors: ["Database not configured"] },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { status: "unavailable", errors: ["Invalid JSON body"] },
      { status: 400 }
    );
  }

  const parsed = updateBackupJobSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        status: "unavailable",
        errors: parsed.error.issues.map((i) => i.message),
      },
      { status: 400 }
    );
  }

  try {
    const existing = await prisma.backupJob.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json(
        { status: "unavailable", errors: ["Backup job not found"] },
        { status: 404 }
      );
    }

    const data = parsed.data;

    let nextRun = existing.nextRunAt;
    if (data.cronSchedule || data.enabled !== undefined) {
      const isEnabled = data.enabled ?? existing.enabled;
      const cron = data.cronSchedule ?? existing.cronSchedule;
      nextRun = isEnabled ? calculateNextRun(cron, new Date()) : null;
    }

    const updated = await prisma.backupJob.update({
      where: { id },
      data: {
        ...data,
        nextRunAt: nextRun,
      },
    });

    await writeAuditLog({
      user: session,
      action: "backup.job.update",
      target: updated.id,
      targetName: updated.name,
      success: true,
      message: `Updated backup job '${updated.name}'`,
    });

    return NextResponse.json({ status: "ok", job: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update backup job";
    return NextResponse.json(
      { status: "unavailable", errors: [message] },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) {
    return session;
  }

  const { id } = await context.params;

  const prisma = getPrisma();
  if (!prisma) {
    return NextResponse.json(
      { status: "unavailable", errors: ["Database not configured"] },
      { status: 503 }
    );
  }

  try {
    const existing = await prisma.backupJob.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json(
        { status: "unavailable", errors: ["Backup job not found"] },
        { status: 404 }
      );
    }

    await prisma.backupJob.delete({
      where: { id },
    });

    await writeAuditLog({
      user: session,
      action: "backup.job.delete",
      target: existing.id,
      targetName: existing.name,
      success: true,
      message: `Deleted backup job '${existing.name}'`,
    });

    return NextResponse.json({ status: "ok", message: "Backup job deleted" });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to delete backup job";
    return NextResponse.json(
      { status: "unavailable", errors: [message] },
      { status: 500 }
    );
  }
}
