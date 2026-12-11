import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { writeAuditLog } from "@/lib/audit/logger";
import type { SessionUser } from "@/lib/auth/session";
import { dumpDatabase } from "@/lib/backup/database-dump";
import { archiveContainerFiles } from "@/lib/backup/files-archive";
import { uploadBackupOffsite } from "@/lib/backup/offsite/uploader";
import { getBackupDirectory } from "@/lib/backup/retention";
import type { BackupExecutionResult } from "@/lib/backup/types";
import { getPrisma } from "@/lib/db/prisma";
import { getDockerClient } from "@/lib/docker/client";

const execFileAsync = promisify(execFile);

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function formatDateForFile(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const mi = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${yyyy}${mm}${dd}_${hh}${mi}${ss}`;
}

export async function resolveCurrentContainerId(
  nameOrId: string
): Promise<string | null> {
  const docker = getDockerClient();
  try {
    const list = await docker.listContainers({ all: true });
    const cleanSearch = nameOrId.replace(/^\//, "");
    const match = list.find((c) => {
      const matchId = c.Id.startsWith(cleanSearch) || c.Id === cleanSearch;
      const matchName = c.Names.some(
        (n) => n.replace(/^\//, "") === cleanSearch
      );
      return matchId || matchName;
    });

    return match ? match.Id : null;
  } catch {
    return null;
  }
}

export async function executeBackupJob(
  jobId: string,
  user?: SessionUser
): Promise<BackupExecutionResult> {
  const prisma = getPrisma();
  if (!prisma) {
    throw new Error("Database not configured");
  }

  const job = await prisma.backupJob.findUnique({
    where: { id: jobId },
  });

  if (!job) {
    throw new Error(`Backup job ${jobId} not found`);
  }

  const startTime = Date.now();

  const history = await prisma.backupHistory.create({
    data: {
      jobId: job.id,
      status: "RUNNING",
      startedAt: new Date(),
    },
  });

  const auditUser: SessionUser = user ?? {
    userId: "system",
    username: "system-scheduler",
  };

  try {
    const backupBaseDir = getBackupDirectory();
    const appDir = path.join(
      backupBaseDir,
      sanitizeFileName(job.containerName)
    );
    await fs.mkdir(appDir, { recursive: true });

    const timestampStr = formatDateForFile(new Date());
    const baseName = `${sanitizeFileName(job.containerName)}_${timestampStr}`;

    const hasDatabase =
      (job.backupType === "DATABASE" || job.backupType === "FULL") &&
      job.databaseType !== "NONE";
    const hasFiles =
      (job.backupType === "FILES" || job.backupType === "FULL") &&
      Boolean(job.filePath);

    if (!hasDatabase && !hasFiles) {
      throw new Error(
        "Job configuration does not specify any database or files to backup"
      );
    }

    let finalFilePath: string;

    if (hasDatabase && hasFiles) {
      // Create temp bundle folder
      const tempBundleDir = path.join(appDir, `temp_${baseName}`);
      await fs.mkdir(tempBundleDir, { recursive: true });

      try {
        // 1. Dump database
        const dbContainerTarget =
          job.dbContainerName ||
          job.dbContainerId ||
          job.containerName ||
          job.containerId;
        const resolvedDbId = await resolveCurrentContainerId(
          dbContainerTarget!
        );
        if (!resolvedDbId) {
          throw new Error(
            `Database container '${dbContainerTarget}' not found or not running`
          );
        }

        const dbFile = path.join(tempBundleDir, "database.sql.gz");
        await dumpDatabase({
          containerId: resolvedDbId,
          databaseType: job.databaseType,
          dbName: job.dbName,
          dbUser: job.dbUser,
          dbPassword: job.dbPassword,
          outputPath: dbFile,
        });

        // 2. Archive files
        const appContainerTarget = job.containerName || job.containerId;
        const resolvedAppId = await resolveCurrentContainerId(
          appContainerTarget!
        );
        if (!resolvedAppId) {
          throw new Error(
            `App container '${appContainerTarget}' not found or not running`
          );
        }

        const filesArchive = path.join(tempBundleDir, "files.tar.gz");
        await archiveContainerFiles({
          containerId: resolvedAppId,
          containerPath: job.filePath!,
          outputPath: filesArchive,
        });

        // 3. Bundle into final tar.gz
        finalFilePath = path.join(appDir, `${baseName}.tar.gz`);
        await execFileAsync("tar", [
          "-czf",
          finalFilePath,
          "-C",
          tempBundleDir,
          ".",
        ]);
      } finally {
        // Clean up temp directory
        await fs.rm(tempBundleDir, { recursive: true, force: true }).catch(() => {});
      }
    } else if (hasDatabase) {
      // Database only
      const dbContainerTarget =
        job.dbContainerName ||
        job.dbContainerId ||
        job.containerName ||
        job.containerId;
      const resolvedDbId = await resolveCurrentContainerId(
        dbContainerTarget!
      );
      if (!resolvedDbId) {
        throw new Error(
          `Database container '${dbContainerTarget}' not found or not running`
        );
      }

      finalFilePath = path.join(appDir, `${baseName}_db.sql.gz`);
      await dumpDatabase({
        containerId: resolvedDbId,
        databaseType: job.databaseType,
        dbName: job.dbName,
        dbUser: job.dbUser,
        dbPassword: job.dbPassword,
        outputPath: finalFilePath,
      });
    } else {
      // Files only
      const appContainerTarget = job.containerName || job.containerId;
      const resolvedAppId = await resolveCurrentContainerId(
        appContainerTarget!
      );
      if (!resolvedAppId) {
        throw new Error(
          `App container '${appContainerTarget}' not found or not running`
        );
      }

      finalFilePath = path.join(appDir, `${baseName}_files.tar.gz`);
      await archiveContainerFiles({
        containerId: resolvedAppId,
        containerPath: job.filePath!,
        outputPath: finalFilePath,
      });
    }

    const stat = await fs.stat(finalFilePath);
    const durationMs = Date.now() - startTime;
    const fileName = path.basename(finalFilePath);

    await prisma.backupHistory.update({
      where: { id: history.id },
      data: {
        status: "SUCCESS",
        fileName,
        filePath: finalFilePath,
        fileSizeBytes: stat.size,
        durationMs,
        completedAt: new Date(),
      },
    });

    await prisma.backupJob.update({
      where: { id: job.id },
      data: {
        lastRunAt: new Date(),
        lastStatus: "SUCCESS",
      },
    });

    await writeAuditLog({
      user: auditUser,
      action: "backup.job.run",
      target: job.id,
      targetName: job.name,
      success: true,
      message: `Backup completed (${Math.round(stat.size / 1024)} KB, ${durationMs}ms)`,
    });

    // Offsite copies run in the background so the job result isn't held up.
    void uploadBackupOffsite(history.id).catch((error) => {
      console.error(
        "[offsite] Upload after backup failed:",
        error instanceof Error ? error.message : error
      );
    });

    return {
      success: true,
      historyId: history.id,
      fileName,
      filePath: finalFilePath,
      fileSizeBytes: stat.size,
      durationMs,
    };
  } catch (error) {
    const durationMs = Date.now() - startTime;
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error during backup";

    await prisma.backupHistory.update({
      where: { id: history.id },
      data: {
        status: "FAILED",
        errorMessage,
        durationMs,
        completedAt: new Date(),
      },
    });

    await prisma.backupJob.update({
      where: { id: job.id },
      data: {
        lastRunAt: new Date(),
        lastStatus: "FAILED",
      },
    });

    await writeAuditLog({
      user: auditUser,
      action: "backup.job.run",
      target: job.id,
      targetName: job.name,
      success: false,
      message: `Backup failed: ${errorMessage}`,
    });

    return {
      success: false,
      durationMs,
      errorMessage,
    };
  }
}
