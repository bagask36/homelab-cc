import fs from "node:fs/promises";
import path from "node:path";

import { writeAuditLog } from "@/lib/audit/logger";
import type { SessionUser } from "@/lib/auth/session";
import { getBackupDirectory } from "@/lib/backup/retention";
import { getOffsiteStorage, safeKey } from "@/lib/backup/offsite/storage";
import { getPrisma } from "@/lib/db/prisma";

const MAX_ATTEMPTS = 3;
const SYSTEM_USER: SessionUser = { userId: "system", username: "system-offsite" };

// Uploads run one at a time so a big archive can't saturate the uplink twice.
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => undefined);
  return next;
}

export function remoteKeyFor(containerName: string, fileName: string): string {
  return safeKey(containerName.replace(/[^a-zA-Z0-9._-]/g, "_"), fileName);
}

async function fileExists(filePath: string | null | undefined) {
  if (!filePath) return false;
  return fs
    .stat(filePath)
    .then((stat) => stat.isFile())
    .catch(() => false);
}

/**
 * Copies one successful backup to every enabled offsite target (or only the
 * given ones). Safe to call repeatedly: targets that already hold the file are
 * skipped.
 */
export function uploadBackupOffsite(
  historyId: string,
  options: { targetIds?: string[]; user?: SessionUser; force?: boolean } = {}
) {
  return enqueue(async () => {
    const prisma = getPrisma();
    if (!prisma) return { uploaded: 0, failed: 0 };

    const history = await prisma.backupHistory.findUnique({
      where: { id: historyId },
      include: { job: true, uploads: true },
    });
    if (
      !history ||
      history.status !== "SUCCESS" ||
      !history.fileName ||
      !(await fileExists(history.filePath))
    ) {
      return { uploaded: 0, failed: 0 };
    }

    const targets = await prisma.offsiteTarget.findMany({
      where: options.targetIds
        ? { id: { in: options.targetIds } }
        : { enabled: true },
    });

    let uploaded = 0;
    let failed = 0;

    for (const target of targets) {
      const existing = history.uploads.find((u) => u.targetId === target.id);
      if (existing?.status === "SUCCESS" && !options.force) continue;

      const key = remoteKeyFor(history.job.containerName, history.fileName);
      const upload = await prisma.backupUpload.upsert({
        where: { historyId_targetId: { historyId, targetId: target.id } },
        create: {
          historyId,
          targetId: target.id,
          status: "UPLOADING",
          remoteKey: key,
          attempts: 1,
        },
        update: {
          status: "UPLOADING",
          remoteKey: key,
          error: null,
          startedAt: new Date(),
          attempts: { increment: 1 },
        },
      });

      try {
        const size = await getOffsiteStorage(target).put(history.filePath!, key);
        await prisma.backupUpload.update({
          where: { id: upload.id },
          data: { status: "SUCCESS", sizeBytes: size, completedAt: new Date() },
        });
        await prisma.offsiteTarget.update({
          where: { id: target.id },
          data: { lastError: null },
        });
        uploaded += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await prisma.backupUpload.update({
          where: { id: upload.id },
          data: { status: "FAILED", error: message, completedAt: new Date() },
        });
        await prisma.offsiteTarget.update({
          where: { id: target.id },
          data: { lastError: message },
        });
        failed += 1;
      }

      await writeAuditLog({
        user: options.user ?? SYSTEM_USER,
        action: "backup.offsite.upload",
        target: historyId,
        targetName: `${history.fileName} → ${target.name}`,
        success: failed === 0,
        message: failed === 0 ? undefined : "Upload failed, see the backup history",
      });
    }

    return { uploaded, failed };
  });
}

/** Retries failed uploads that still have a local file, up to MAX_ATTEMPTS. */
export async function retryFailedUploads() {
  const prisma = getPrisma();
  if (!prisma) return;
  const failed = await prisma.backupUpload.findMany({
    where: {
      status: "FAILED",
      attempts: { lt: MAX_ATTEMPTS },
      target: { enabled: true },
    },
    select: { historyId: true, targetId: true },
  });
  for (const upload of failed) {
    await uploadBackupOffsite(upload.historyId, { targetIds: [upload.targetId] });
  }
}

/**
 * Deletes offsite copies older than each target's retention, then drops
 * history rows that have neither a local file nor an offsite copy left.
 */
export async function pruneOffsiteCopies() {
  const prisma = getPrisma();
  if (!prisma) return { deleted: 0 };

  let deleted = 0;
  const targets = await prisma.offsiteTarget.findMany({
    where: { retentionDays: { not: null } },
  });

  for (const target of targets) {
    const cutoff = new Date(Date.now() - target.retentionDays! * 86_400_000);
    const expired = await prisma.backupUpload.findMany({
      where: { targetId: target.id, history: { startedAt: { lt: cutoff } } },
    });
    if (expired.length === 0) continue;

    const storage = getOffsiteStorage(target);
    for (const upload of expired) {
      try {
        if (upload.remoteKey && upload.status === "SUCCESS") {
          await storage.delete(upload.remoteKey);
        }
        await prisma.backupUpload.delete({ where: { id: upload.id } });
        deleted += 1;
      } catch (error) {
        console.error(
          `[offsite] Failed to prune ${upload.remoteKey} on ${target.name}:`,
          error instanceof Error ? error.message : error
        );
      }
    }
  }

  await prisma.backupHistory.deleteMany({
    where: { filePath: null, status: "SUCCESS", uploads: { none: {} } },
  });

  if (deleted > 0) {
    console.log(`[offsite] Pruned ${deleted} expired offsite copies`);
  }
  return { deleted };
}

/** Best-effort removal of every offsite copy of one backup. */
export async function deleteOffsiteCopies(historyId: string) {
  const prisma = getPrisma();
  if (!prisma) return;
  const uploads = await prisma.backupUpload.findMany({
    where: { historyId, status: "SUCCESS" },
    include: { target: true },
  });
  for (const upload of uploads) {
    if (!upload.remoteKey) continue;
    try {
      await getOffsiteStorage(upload.target).delete(upload.remoteKey);
    } catch (error) {
      console.error(
        `[offsite] Failed to delete ${upload.remoteKey} on ${upload.target.name}:`,
        error instanceof Error ? error.message : error
      );
    }
  }
}

/**
 * Returns a local path for a backup archive: the original file when it still
 * exists, otherwise a copy downloaded from the first offsite target that has it.
 */
export async function obtainBackupFile(historyId: string): Promise<{
  filePath: string;
  source: string;
  cleanup: () => Promise<void>;
}> {
  const prisma = getPrisma();
  if (!prisma) throw new Error("Database not configured");

  const history = await prisma.backupHistory.findUnique({
    where: { id: historyId },
    include: {
      uploads: { where: { status: "SUCCESS" }, include: { target: true } },
    },
  });
  if (!history?.fileName) throw new Error("Backup not found");

  if (await fileExists(history.filePath)) {
    return {
      filePath: history.filePath!,
      source: "local",
      cleanup: async () => {},
    };
  }

  const tempDir = await fs.mkdtemp(
    path.join(getBackupDirectory(), ".restore-download-")
  );
  const destination = path.join(tempDir, path.basename(history.fileName));
  const cleanup = () => fs.rm(tempDir, { recursive: true, force: true });

  for (const upload of history.uploads) {
    if (!upload.remoteKey) continue;
    try {
      await getOffsiteStorage(upload.target).get(upload.remoteKey, destination);
      return { filePath: destination, source: upload.target.name, cleanup };
    } catch (error) {
      console.error(
        `[offsite] Download from ${upload.target.name} failed:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  await cleanup();
  throw new Error(
    "The local file is gone and no offsite target could provide a copy"
  );
}
