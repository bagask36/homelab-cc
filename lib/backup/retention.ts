import fs from "node:fs/promises";
import path from "node:path";

import { getPrisma } from "@/lib/db/prisma";

export type PruneResult = {
  deletedCount: number;
  freedBytes: number;
};

export async function pruneExpiredBackups(): Promise<PruneResult> {
  const prisma = getPrisma();
  if (!prisma) {
    return { deletedCount: 0, freedBytes: 0 };
  }

  let deletedCount = 0;
  let freedBytes = 0;

  try {
    const jobs = await prisma.backupJob.findMany({
      include: {
        histories: {
          where: {
            status: "SUCCESS",
          },
        },
      },
    });

    const now = Date.now();

    for (const job of jobs) {
      const retentionMs = (job.retentionDays || 7) * 24 * 60 * 60 * 1000;
      const cutoff = new Date(now - retentionMs);

      const expiredHistories = job.histories.filter(
        (h) => new Date(h.startedAt).getTime() < cutoff.getTime()
      );

      for (const history of expiredHistories) {
        if (history.filePath) {
          try {
            const stat = await fs.stat(history.filePath);
            freedBytes += stat.size;
            await fs.unlink(history.filePath);
          } catch {
            // File might have already been removed or does not exist
          }
        }

        await prisma.backupHistory.delete({
          where: { id: history.id },
        });

        deletedCount += 1;
      }
    }

    if (deletedCount > 0) {
      console.log(
        `[backup-retention] Pruned ${deletedCount} expired backup(s), freed ${freedBytes} bytes`
      );
    }
  } catch (error) {
    console.error(
      "[backup-retention] Error pruning expired backups:",
      error instanceof Error ? error.message : error
    );
  }

  return { deletedCount, freedBytes };
}

export async function deleteBackupFileAndRecord(
  historyId: string
): Promise<boolean> {
  const prisma = getPrisma();
  if (!prisma) return false;

  const history = await prisma.backupHistory.findUnique({
    where: { id: historyId },
  });

  if (!history) return false;

  if (history.filePath) {
    try {
      await fs.unlink(history.filePath);
    } catch {
      // Ignore if file already missing
    }
  }

  await prisma.backupHistory.delete({
    where: { id: historyId },
  });

  return true;
}

export function getBackupDirectory(): string {
  const dir = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");
  return dir;
}
