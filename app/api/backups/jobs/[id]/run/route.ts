import { NextResponse } from "next/server";

import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { executeBackupJob } from "@/lib/backup/executor";
import { getPrisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(_request: Request, context: RouteContext) {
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
    const job = await prisma.backupJob.findUnique({
      where: { id },
    });

    if (!job) {
      return NextResponse.json(
        { status: "unavailable", errors: ["Backup job not found"] },
        { status: 404 }
      );
    }

    const result = await executeBackupJob(id, session);

    if (!result.success) {
      return NextResponse.json(
        {
          status: "unavailable",
          errors: [result.errorMessage || "Backup execution failed"],
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      status: "ok",
      message: `Backup for ${job.name} completed successfully`,
      result,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to execute backup job";
    return NextResponse.json(
      { status: "unavailable", errors: [message] },
      { status: 500 }
    );
  }
}
