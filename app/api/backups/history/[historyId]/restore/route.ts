import { NextResponse } from "next/server";

import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { startRestore } from "@/lib/backup/restore";
import { jsonError } from "@/lib/notifications/channels";
import { restoreRequestSchema } from "@/types/offsite";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ historyId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const { historyId } = await context.params;

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    // Empty body: use the defaults.
  }

  const parsed = restoreRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues.map((issue) => issue.message), 400);
  }

  try {
    const run = await startRestore(historyId, parsed.data, session);
    return NextResponse.json({ status: "ok", run }, { status: 202 });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to start restore",
      409
    );
  }
}
