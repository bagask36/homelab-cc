import { NextResponse } from "next/server";

import { queryAuditLogs } from "@/lib/audit/logger";
import {
  isSessionUser,
  requireApiSession,
} from "@/lib/auth/require-session";
import { auditLogsResponseSchema, isAuditCategory } from "@/types/audit";

export const dynamic = "force-dynamic";

function positiveInt(value: string | null, fallback: number, max: number) {
  const parsed = Number(value ?? fallback);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
}

export async function GET(request: Request) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) {
    return session;
  }

  const { searchParams } = new URL(request.url);
  // `limit` is the older name for pageSize.
  const pageSize = positiveInt(
    searchParams.get("pageSize") ?? searchParams.get("limit"),
    50,
    200
  );
  const page = positiveInt(searchParams.get("page"), 1, 100_000);
  const category = searchParams.get("category");
  const status = searchParams.get("status");
  const sort = searchParams.get("sort");
  const q = searchParams.get("q")?.slice(0, 200) ?? undefined;

  try {
    const { logs, total } = await queryAuditLogs({
      page,
      pageSize,
      q,
      category: isAuditCategory(category) ? category : undefined,
      status: status === "success" || status === "failed" ? status : undefined,
      sort: sort === "asc" ? "asc" : "desc",
    });

    return NextResponse.json(
      auditLogsResponseSchema.parse({
        status: "ok",
        logs,
        total,
        page,
        pageSize,
      })
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load audit logs";

    return NextResponse.json(
      auditLogsResponseSchema.parse({
        status: "unavailable",
        logs: [],
        total: 0,
        page,
        pageSize,
        errors: [message],
      }),
      { status: 500 }
    );
  }
}
