import { NextResponse } from "next/server";

import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { uploadBackupOffsite } from "@/lib/backup/offsite/uploader";
import { getPrisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/notifications/channels";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ historyId: string }> };

/** Uploads (or re-uploads failed copies of) one backup to the enabled targets. */
export async function POST(_request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  const { historyId } = await context.params;
  const [history, targets] = await Promise.all([
    prisma.backupHistory.findUnique({ where: { id: historyId } }),
    prisma.offsiteTarget.count({ where: { enabled: true } }),
  ]);
  if (!history || history.status !== "SUCCESS") {
    return jsonError("Only a successful backup can be uploaded", 404);
  }
  if (!history.filePath) return jsonError("The local file no longer exists", 409);
  if (targets === 0) return jsonError("No enabled offsite target", 409);

  void uploadBackupOffsite(historyId, { user: session }).catch(() => {});
  return NextResponse.json({ status: "ok", message: "Upload started" }, { status: 202 });
}
