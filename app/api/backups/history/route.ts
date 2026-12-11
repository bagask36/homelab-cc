import { NextResponse } from "next/server";

import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { getPrisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) {
    return session;
  }

  const prisma = getPrisma();
  if (!prisma) {
    return NextResponse.json(
      { status: "unavailable", errors: ["Database not configured"] },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const take = Math.min(parseInt(searchParams.get("take") || "50", 10), 100);
  const jobId = searchParams.get("jobId") || undefined;

  try {
    const history = await prisma.backupHistory.findMany({
      where: jobId ? { jobId } : undefined,
      orderBy: { startedAt: "desc" },
      take,
      include: {
        job: {
          select: {
            id: true,
            name: true,
            containerName: true,
            backupType: true,
            databaseType: true,
            filePath: true,
          },
        },
        uploads: {
          select: {
            id: true,
            targetId: true,
            status: true,
            error: true,
            completedAt: true,
            target: { select: { name: true } },
          },
        },
      },
    });

    return NextResponse.json({ status: "ok", history });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch backup history";
    return NextResponse.json(
      { status: "unavailable", errors: [message] },
      { status: 500 }
    );
  }
}
