import fs from "node:fs";
import { PassThrough } from "node:stream";
import { pipeline } from "node:stream/promises";
import zlib from "node:zlib";

import { getDockerClient } from "@/lib/docker/client";
import type { DatabaseType } from "@/lib/backup/types";

export type DumpDatabaseParams = {
  containerId: string;
  databaseType: DatabaseType;
  dbName?: string | null;
  dbUser?: string | null;
  dbPassword?: string | null;
  outputPath: string;
};

export async function dumpDatabase({
  containerId,
  databaseType,
  dbName,
  dbUser,
  dbPassword,
  outputPath,
}: DumpDatabaseParams): Promise<void> {
  const docker = getDockerClient();
  const container = docker.getContainer(containerId);

  let cmd: string[];
  const env: string[] = [];

  switch (databaseType) {
    case "POSTGRES": {
      const user = dbUser || "postgres";
      const db = dbName || user;
      if (dbPassword) {
        env.push(`PGPASSWORD=${dbPassword}`);
      }
      cmd = ["pg_dump", "-U", user, "-d", db];
      break;
    }
    case "MYSQL": {
      const user = dbUser || "root";
      const db = dbName || "";
      if (dbPassword) {
        env.push(`MYSQL_PWD=${dbPassword}`);
      }
      cmd = ["mysqldump", "-u", user];
      if (db) {
        cmd.push(db);
      } else {
        cmd.push("--all-databases");
      }
      break;
    }
    case "MONGODB": {
      cmd = ["mongodump", "--archive"];
      if (dbUser) cmd.push("-u", dbUser);
      if (dbPassword) cmd.push("-p", dbPassword);
      if (dbName) cmd.push("--db", dbName);
      break;
    }
    case "SQLITE": {
      const sqlitePath = dbName || "/data/app.db";
      cmd = ["sqlite3", sqlitePath, ".dump"];
      break;
    }
    case "NONE":
    default:
      return;
  }

  const exec = await container.exec({
    Cmd: cmd,
    Env: env,
    AttachStdout: true,
    AttachStderr: true,
    Tty: false,
  });

  const rawStream = (await exec.start({
    hijack: true,
    stdin: false,
  })) as NodeJS.ReadableStream;

  const stdoutStream = new PassThrough();
  const stderrStream = new PassThrough();
  const stderrChunks: Buffer[] = [];

  stderrStream.on("data", (chunk: Buffer) => {
    stderrChunks.push(chunk);
  });

  // Demux docker stream into stdout and stderr
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (docker as any).modem.demuxStream(rawStream, stdoutStream, stderrStream);

  // demuxStream never ends its outputs; without this the pipeline below
  // waits forever and the gzip file is left empty.
  const endOutputs = () => {
    stdoutStream.end();
    stderrStream.end();
  };
  rawStream.on("end", endOutputs);
  rawStream.on("close", endOutputs);
  rawStream.on("error", (error) => stdoutStream.destroy(error as Error));

  const gzip = zlib.createGzip({ level: 6 });
  const fileOut = fs.createWriteStream(outputPath);

  const pipePromise = pipeline(stdoutStream, gzip, fileOut);

  // Wait for stream to finish piping
  await pipePromise;

  // Check exit code of exec
  const inspectResult = await exec.inspect();
  if (inspectResult.ExitCode !== 0 && inspectResult.ExitCode !== null) {
    const stderrMsg = Buffer.concat(stderrChunks).toString("utf8").trim();
    throw new Error(
      `Database dump failed with exit code ${inspectResult.ExitCode}: ${
        stderrMsg || "Unknown error"
      }`
    );
  }
}
