import { executeBackupJob } from "@/lib/backup/executor";
import {
  pruneOffsiteCopies,
  retryFailedUploads,
} from "@/lib/backup/offsite/uploader";
import { pruneExpiredBackups } from "@/lib/backup/retention";
import { getPrisma, isDatabaseConfigured } from "@/lib/db/prisma";

const SCHEDULER_TICK_MS = 60_000; // Check every 60 seconds
const RETENTION_INTERVAL_MS = 60 * 60 * 1000; // Prune every 1 hour

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let retentionTimer: ReturnType<typeof setInterval> | null = null;
let isRunningTick = false;

export function parseCronPart(part: string, min: number, max: number): number[] {
  if (part === "*") {
    const res: number[] = [];
    for (let i = min; i <= max; i++) res.push(i);
    return res;
  }

  if (part.startsWith("*/")) {
    const step = parseInt(part.slice(2), 10);
    const res: number[] = [];
    if (!Number.isNaN(step) && step > 0) {
      for (let i = min; i <= max; i += step) res.push(i);
    }
    return res;
  }

  if (part.includes(",")) {
    return part
      .split(",")
      .map((p) => parseInt(p.trim(), 10))
      .filter((n) => !Number.isNaN(n) && n >= min && n <= max);
  }

  const val = parseInt(part, 10);
  if (!Number.isNaN(val) && val >= min && val <= max) {
    return [val];
  }

  return [];
}

export function calculateNextRun(
  cronExpr: string,
  fromDate = new Date()
): Date {
  const parts = cronExpr.trim().split(/\s+/);
  if (parts.length !== 5) {
    // Fallback: 24 hours from now
    return new Date(fromDate.getTime() + 24 * 60 * 60 * 1000);
  }

  const [minPart, hourPart, domPart, monPart, dowPart] = parts;
  const validMinutes = parseCronPart(minPart, 0, 59);
  const validHours = parseCronPart(hourPart, 0, 23);
  const validDoms = parseCronPart(domPart, 1, 31);
  const validMonths = parseCronPart(monPart, 1, 12);
  const validDows = parseCronPart(dowPart, 0, 6);

  // Start from next minute
  const candidate = new Date(fromDate);
  candidate.setSeconds(0, 0);
  candidate.setMinutes(candidate.getMinutes() + 1);

  // Search up to 365 days forward
  const maxIterations = 60 * 24 * 366;
  for (let i = 0; i < maxIterations; i++) {
    const m = candidate.getMinutes();
    const h = candidate.getHours();
    const dom = candidate.getDate();
    const mon = candidate.getMonth() + 1;
    const dow = candidate.getDay();

    if (
      validMinutes.includes(m) &&
      validHours.includes(h) &&
      validDoms.includes(dom) &&
      validMonths.includes(mon) &&
      validDows.includes(dow)
    ) {
      return candidate;
    }

    candidate.setMinutes(candidate.getMinutes() + 1);
  }

  return new Date(fromDate.getTime() + 24 * 60 * 60 * 1000);
}

export function startBackupScheduler(): void {
  if (!isDatabaseConfigured() || schedulerTimer) {
    return;
  }

  console.log("[backup-scheduler] Starting backup scheduler worker...");

  // Run first check after a slight delay
  setTimeout(() => {
    void runSchedulerTick();
    void runMaintenance();
  }, 10_000);

  schedulerTimer = setInterval(() => {
    void runSchedulerTick();
  }, SCHEDULER_TICK_MS);

  retentionTimer = setInterval(() => {
    void runMaintenance();
  }, RETENTION_INTERVAL_MS);
}

async function runMaintenance(): Promise<void> {
  try {
    await pruneExpiredBackups();
    await retryFailedUploads();
    await pruneOffsiteCopies();
  } catch (error) {
    console.error(
      "[backup-scheduler] Maintenance failed:",
      error instanceof Error ? error.message : error
    );
  }
}

export function stopBackupScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  if (retentionTimer) {
    clearInterval(retentionTimer);
    retentionTimer = null;
  }
}

async function runSchedulerTick(): Promise<void> {
  if (isRunningTick) return;
  isRunningTick = true;

  const prisma = getPrisma();
  if (!prisma) {
    isRunningTick = false;
    return;
  }

  try {
    const now = new Date();

    const dueJobs = await prisma.backupJob.findMany({
      where: {
        enabled: true,
        OR: [{ nextRunAt: { lte: now } }, { nextRunAt: null }],
      },
    });

    for (const job of dueJobs) {
      // If nextRunAt was null and never run, compute nextRunAt first
      if (!job.nextRunAt && !job.lastRunAt) {
        const next = calculateNextRun(job.cronSchedule, now);
        await prisma.backupJob.update({
          where: { id: job.id },
          data: { nextRunAt: next },
        });
        continue;
      }

      console.log(`[backup-scheduler] Executing scheduled backup for ${job.name}...`);

      await executeBackupJob(job.id);

      const nextRun = calculateNextRun(job.cronSchedule, new Date());
      await prisma.backupJob.update({
        where: { id: job.id },
        data: { nextRunAt: nextRun },
      });
    }
  } catch (error) {
    console.error(
      "[backup-scheduler] Error in scheduler tick:",
      error instanceof Error ? error.message : error
    );
  } finally {
    isRunningTick = false;
  }
}
