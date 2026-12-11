import { NextResponse } from "next/server";

import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { listRestoreRuns } from "@/lib/backup/restore";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  return NextResponse.json({ status: "ok", runs: listRestoreRuns() });
}
