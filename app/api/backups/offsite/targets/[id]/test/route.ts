import { NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { getOffsiteStorage } from "@/lib/backup/offsite/storage";
import { getPrisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/notifications/channels";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  const { id } = await context.params;
  const target = await prisma.offsiteTarget.findUnique({ where: { id } });
  if (!target) return jsonError("Target not found", 404);

  let error: string | null = null;
  try {
    await getOffsiteStorage(target).test();
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }

  await prisma.offsiteTarget.update({ where: { id }, data: { lastError: error } });
  await writeAuditLog({
    user: session,
    action: "offsite.target.test",
    target: target.id,
    targetName: target.name,
    success: !error,
    message: error ?? "Write, read and delete succeeded",
  });

  return error
    ? jsonError(error, 502)
    : NextResponse.json({ status: "ok", message: "Write and delete succeeded" });
}
