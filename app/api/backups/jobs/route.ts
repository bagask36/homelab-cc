import { NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { calculateNextRun } from "@/lib/backup/scheduler";
import { createBackupJobSchema } from "@/lib/backup/types";
import { getPrisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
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

  try {
    const jobs = await prisma.backupJob.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        histories: {
          orderBy: { startedAt: "desc" },
          take: 1,
        },
      },
    });

    const formattedJobs = jobs.map((job) => ({
      ...job,
      lastHistory: job.histories[0] || null,
    }));

    return NextResponse.json({ status: "ok", jobs: formattedJobs });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch backup jobs";
    return NextResponse.json(
      { status: "unavailable", errors: [message] },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { status: "unavailable", errors: ["Invalid JSON body"] },
      { status: 400 }
    );
  }

  const parsed = createBackupJobSchema.safeParse(body);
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
    const data = parsed.data;
    const nextRun = data.enabled
      ? calculateNextRun(data.cronSchedule, new Date())
      : null;

    const newJob = await prisma.backupJob.create({
      data: {
        name: data.name,
        containerId: data.containerId,
        containerName: data.containerName,
        backupType: data.backupType,
        databaseType: data.databaseType,
        dbContainerId: data.dbContainerId,
        dbContainerName: data.dbContainerName,
        dbUser: data.dbUser,
        dbName: data.dbName,
        dbPassword: data.dbPassword,
        filePath: data.filePath,
        cronSchedule: data.cronSchedule,
        retentionDays: data.retentionDays,
        enabled: data.enabled,
        nextRunAt: nextRun,
      },
    });

    await writeAuditLog({
      user: session,
      action: "backup.job.create",
      target: newJob.id,
      targetName: newJob.name,
      success: true,
      message: `Created backup job '${newJob.name}' for container '${newJob.containerName}'`,
    });

    return NextResponse.json({ status: "ok", job: newJob }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create backup job";
    return NextResponse.json(
      { status: "unavailable", errors: [message] },
      { status: 500 }
    );
  }
}
