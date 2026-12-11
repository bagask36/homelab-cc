import { NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { parseOffsiteConfig, toTargetView } from "@/lib/backup/offsite/targets";
import { getPrisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/notifications/channels";
import { updateOffsiteTargetSchema } from "@/types/offsite";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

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

  const parsed = updateOffsiteTargetSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues.map((issue) => issue.message), 400);
  }

  try {
    const existing = await prisma.offsiteTarget.findUnique({ where: { id } });
    if (!existing) return jsonError("Target not found", 404);

    const { config: incoming, ...rest } = parsed.data;
    let config: Record<string, unknown> | undefined;
    if (incoming) {
      const result = parseOffsiteConfig(existing.type, incoming, existing.config);
      if (!result.success) return jsonError(result.errors, 400);
      config = result.config;
    }

    const row = await prisma.offsiteTarget.update({
      where: { id },
      data: {
        ...rest,
        ...(config ? { config: config as object, lastError: null } : {}),
      },
    });

    await writeAuditLog({
      user: session,
      action: "offsite.target.update",
      target: row.id,
      targetName: row.name,
      success: true,
      message: `Updated offsite target '${row.name}'`,
    });

    return NextResponse.json({ status: "ok", target: toTargetView(row) });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to update target",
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
    const existing = await prisma.offsiteTarget.findUnique({ where: { id } });
    if (!existing) return jsonError("Target not found", 404);

    // Files already stored on the target are left in place.
    await prisma.offsiteTarget.delete({ where: { id } });
    await prisma.backupHistory.deleteMany({
      where: { filePath: null, status: "SUCCESS", uploads: { none: {} } },
    });

    await writeAuditLog({
      user: session,
      action: "offsite.target.delete",
      target: existing.id,
      targetName: existing.name,
      success: true,
      message: `Deleted offsite target '${existing.name}' (stored files were kept)`,
    });

    return NextResponse.json({ status: "ok" });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to delete target",
      500
    );
  }
}
