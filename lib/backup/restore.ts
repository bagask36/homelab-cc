import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";

import { writeAuditLog } from "@/lib/audit/logger";
import type { SessionUser } from "@/lib/auth/session";
import { execInContainer } from "@/lib/backup/docker-exec";
import {
  executeBackupJob,
  resolveCurrentContainerId,
} from "@/lib/backup/executor";
import { obtainBackupFile } from "@/lib/backup/offsite/uploader";
import { getBackupDirectory } from "@/lib/backup/retention";
import type { BackupJob } from "@/lib/backup/types";
import { getPrisma } from "@/lib/db/prisma";
import { getDockerClient } from "@/lib/docker/client";
import type { RestoreRequest, RestoreRunView } from "@/types/offsite";

const execFileAsync = promisify(execFile);
const MAX_RUNS_KEPT = 20;

/* ------------------------------------------------------------------ */
/* Run registry: restores run in the background (a tunnel would cut a  */
/* long request) and the UI polls their progress.                      */
/* ------------------------------------------------------------------ */

const runs = new Map<string, RestoreRunView>();

function newRun(historyId: string, jobName: string, fileName: string) {
  const run: RestoreRunView = {
    id: `restore_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    historyId,
    jobName,
    fileName,
    status: "running",
    step: "Starting",
    log: [],
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
  };
  runs.set(run.id, run);
  while (runs.size > MAX_RUNS_KEPT) {
    runs.delete(runs.keys().next().value!);
  }
  return run;
}

function step(run: RestoreRunView, message: string) {
  run.step = message;
  run.log.push(`${new Date().toLocaleTimeString()}  ${message}`);
}

export function listRestoreRuns(): RestoreRunView[] {
  return [...runs.values()].reverse();
}

export function getRestoreRun(id: string): RestoreRunView | undefined {
  return runs.get(id);
}

export function isRestoreRunning(historyId?: string) {
  return [...runs.values()].some(
    (run) =>
      run.status === "running" && (!historyId || run.historyId === historyId)
  );
}

/* ------------------------------------------------------------------ */
/* Archive layout                                                      */
/* ------------------------------------------------------------------ */

export type BackupContents = { database: boolean; files: boolean };

/** Mirrors the file names written by executeBackupJob. */
export function backupContents(fileName: string): BackupContents {
  if (fileName.endsWith("_db.sql.gz")) return { database: true, files: false };
  if (fileName.endsWith("_files.tar.gz")) return { database: false, files: true };
  return { database: true, files: true };
}

async function unpack(
  archive: string,
  fileName: string,
  workDir: string
): Promise<{ databaseDump?: string; filesArchive?: string }> {
  if (fileName.endsWith("_db.sql.gz")) return { databaseDump: archive };
  if (fileName.endsWith("_files.tar.gz")) return { filesArchive: archive };

  await execFileAsync("tar", ["-xzf", archive, "-C", workDir]);
  const has = (name: string) =>
    fs
      .stat(path.join(workDir, name))
      .then(() => path.join(workDir, name))
      .catch(() => undefined);
  return {
    databaseDump: await has("database.sql.gz"),
    filesArchive: await has("files.tar.gz"),
  };
}

/* ------------------------------------------------------------------ */
/* Database                                                            */
/* ------------------------------------------------------------------ */

function quoteIdent(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

function countSqlErrors(stderr: string) {
  return stderr.split("\n").filter((line) => /\bERROR\b/.test(line)).length;
}

async function restoreDatabase(
  job: BackupJob,
  dumpPath: string,
  run: RestoreRunView
) {
  const target =
    job.dbContainerName || job.dbContainerId || job.containerName || job.containerId;
  const containerId = target ? await resolveCurrentContainerId(target) : null;
  if (!containerId) {
    throw new Error(`Database container '${target}' not found`);
  }

  const input = () => createReadStream(dumpPath).pipe(zlib.createGunzip());
  const env: string[] = [];

  switch (job.databaseType) {
    case "POSTGRES": {
      const user = job.dbUser || "postgres";
      const db = job.dbName || user;
      if (job.dbPassword) env.push(`PGPASSWORD=${job.dbPassword}`);

      // A plain pg_dump has no DROP statements, so start from an empty database.
      step(run, `Recreating database ${db}`);
      for (const sql of [
        `DROP DATABASE IF EXISTS ${quoteIdent(db)} WITH (FORCE)`,
        `CREATE DATABASE ${quoteIdent(db)} OWNER ${quoteIdent(user)}`,
      ]) {
        const result = await execInContainer(
          containerId,
          ["psql", "-U", user, "-d", "template1", "-v", "ON_ERROR_STOP=1", "-c", sql],
          { env }
        );
        if (result.exitCode !== 0) {
          throw new Error(`psql failed: ${result.stderr.trim() || result.stdout.trim()}`);
        }
      }

      step(run, `Loading dump into ${db}`);
      const result = await execInContainer(
        containerId,
        ["psql", "-U", user, "-d", db, "-q"],
        { env, input: input() }
      );
      if (result.exitCode !== 0) {
        throw new Error(`psql exited with ${result.exitCode}: ${result.stderr.trim()}`);
      }
      const errors = countSqlErrors(result.stderr);
      if (errors > 0) {
        step(run, `Database loaded with ${errors} SQL error(s), check the app`);
      }
      return;
    }
    case "MYSQL": {
      const user = job.dbUser || "root";
      if (job.dbPassword) env.push(`MYSQL_PWD=${job.dbPassword}`);
      step(run, "Loading dump with mysql");
      const cmd = ["mysql", "-u", user];
      if (job.dbName) cmd.push(job.dbName);
      const result = await execInContainer(containerId, cmd, { env, input: input() });
      if (result.exitCode !== 0) {
        throw new Error(`mysql exited with ${result.exitCode}: ${result.stderr.trim()}`);
      }
      return;
    }
    case "MONGODB": {
      step(run, "Running mongorestore --drop");
      const cmd = ["mongorestore", "--archive", "--drop"];
      if (job.dbUser) cmd.push("-u", job.dbUser);
      if (job.dbPassword) cmd.push("-p", job.dbPassword);
      if (job.dbName) cmd.push("--nsInclude", `${job.dbName}.*`);
      const result = await execInContainer(containerId, cmd, { input: input() });
      if (result.exitCode !== 0) {
        throw new Error(`mongorestore exited with ${result.exitCode}: ${result.stderr.trim()}`);
      }
      return;
    }
    case "SQLITE": {
      const dbPath = job.dbName || "/data/app.db";
      step(run, `Rebuilding ${dbPath}`);
      // Build the new file beside the old one, then swap it in.
      const script =
        'set -e; rm -f "$P.hcc-new"; sqlite3 "$P.hcc-new"; mv "$P.hcc-new" "$P"';
      const result = await execInContainer(containerId, ["sh", "-c", script], {
        env: [`P=${dbPath}`],
        input: input(),
      });
      if (result.exitCode !== 0) {
        throw new Error(`sqlite3 exited with ${result.exitCode}: ${result.stderr.trim()}`);
      }
      return;
    }
    case "NONE":
      throw new Error("This job has no database configured");
  }
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

async function restoreFiles(
  job: BackupJob,
  archivePath: string,
  stopContainer: boolean,
  run: RestoreRunView
) {
  if (!job.filePath) throw new Error("This job has no file path configured");

  const target = job.containerName || job.containerId;
  const containerId = target ? await resolveCurrentContainerId(target) : null;
  if (!containerId) throw new Error(`Container '${target}' not found`);

  const container = getDockerClient().getContainer(containerId);
  const wasRunning = (await container.inspect()).State.Running;

  if (stopContainer && wasRunning) {
    step(run, `Stopping ${job.containerName}`);
    await container.stop({ t: 20 });
  }

  try {
    // getArchive's tar holds the folder itself, so extract into its parent.
    const parent = path.posix.dirname(job.filePath.replace(/\/+$/, "")) || "/";
    step(run, `Extracting files into ${parent}`);
    await container.putArchive(
      createReadStream(archivePath).pipe(zlib.createGunzip()),
      { path: parent }
    );
  } finally {
    if (stopContainer && wasRunning) {
      step(run, `Starting ${job.containerName}`);
      await container.start().catch((error: unknown) => {
        // 304 = already running.
        if ((error as { statusCode?: number }).statusCode !== 304) throw error;
      });
    }
  }
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export async function startRestore(
  historyId: string,
  request: RestoreRequest,
  user: SessionUser
): Promise<RestoreRunView> {
  const prisma = getPrisma();
  if (!prisma) throw new Error("Database not configured");

  const history = await prisma.backupHistory.findUnique({
    where: { id: historyId },
    include: { job: true },
  });
  if (!history || history.status !== "SUCCESS" || !history.fileName) {
    throw new Error("Only a successful backup can be restored");
  }
  if (isRestoreRunning()) {
    throw new Error("Another restore is still running");
  }

  const contents = backupContents(history.fileName);
  const doDatabase = request.restoreDatabase && contents.database;
  const doFiles = request.restoreFiles && contents.files;
  if (!doDatabase && !doFiles) {
    throw new Error("Nothing selected to restore");
  }

  const run = newRun(historyId, history.job.name, history.fileName);
  void runRestore(run, history.job, history.fileName, {
    ...request,
    restoreDatabase: doDatabase,
    restoreFiles: doFiles,
  }, user);
  return run;
}

async function runRestore(
  run: RestoreRunView,
  job: BackupJob,
  fileName: string,
  request: RestoreRequest,
  user: SessionUser
) {
  let workDir: string | null = null;
  let releaseFile: (() => Promise<void>) | null = null;

  try {
    if (request.safetyBackup) {
      step(run, "Taking a safety backup of the current state");
      const safety = await executeBackupJob(job.id, user);
      if (!safety.success) {
        throw new Error(`Safety backup failed: ${safety.errorMessage}`);
      }
      step(run, `Safety backup saved as ${safety.fileName}`);
    }

    step(run, "Fetching backup archive");
    const file = await obtainBackupFile(run.historyId);
    releaseFile = file.cleanup;
    if (file.source !== "local") {
      step(run, `Local file missing, downloaded from ${file.source}`);
    }

    workDir = await fs.mkdtemp(path.join(getBackupDirectory(), ".restore-"));
    const parts = await unpack(file.filePath, fileName, workDir);

    // Database first: with stopContainer the app (which may host the DB) goes down.
    if (request.restoreDatabase) {
      if (!parts.databaseDump) throw new Error("Archive has no database dump");
      await restoreDatabase(job, parts.databaseDump, run);
    }
    if (request.restoreFiles) {
      if (!parts.filesArchive) throw new Error("Archive has no files archive");
      await restoreFiles(job, parts.filesArchive, request.stopContainer, run);
    }

    step(run, "Restore finished");
    run.status = "success";
  } catch (error) {
    run.status = "failed";
    run.error = error instanceof Error ? error.message : String(error);
    step(run, `Failed: ${run.error}`);
  } finally {
    run.finishedAt = new Date().toISOString();
    if (workDir) await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    if (releaseFile) await releaseFile().catch(() => {});

    const what = [
      request.restoreDatabase && "database",
      request.restoreFiles && "files",
    ]
      .filter(Boolean)
      .join(" + ");
    await writeAuditLog({
      user,
      action: "backup.restore",
      target: run.historyId,
      targetName: `${job.name} ← ${fileName}`,
      success: run.status === "success",
      message:
        run.status === "success"
          ? `Restored ${what}`
          : `Restore of ${what} failed: ${run.error}`,
    });
  }
}
