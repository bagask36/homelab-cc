import { NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { deleteBackupFileAndRecord } from "@/lib/backup/retention";
import { getPrisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ historyId: string }>;
};

export async function DELETE(_request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) {
    return session;
  }

  const { historyId } = await context.params;

  const prisma = getPrisma();
  if (!prisma) {
    return NextResponse.json(
      { status: "unavailable", errors: ["Database not configured"] },
      { status: 503 }
    );
  }

  try {
    const existing = await prisma.backupHistory.findUnique({
      where: { id: historyId },
      include: { job: true },
    });

    if (!existing) {
      return NextResponse.json(
        { status: "unavailable", errors: ["Backup history not found"] },
        { status: 404 }
      );
    }

    await deleteBackupFileAndRecord(historyId);

    await writeAuditLog({
      user: session,
      action: "backup.history.delete",
      target: historyId,
      targetName: existing.fileName || existing.job?.name || "backup-file",
      success: true,
      message: `Deleted backup file '${existing.fileName}'`,
    });

    return NextResponse.json({
      status: "ok",
      message: "Backup file and record deleted",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to delete backup file";
    return NextResponse.json(
      { status: "unavailable", errors: [message] },
      { status: 500 }
    );
  }
}
