import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import zlib from "node:zlib";

import { getDockerClient } from "@/lib/docker/client";

export type ArchiveFilesParams = {
  containerId: string;
  containerPath: string;
  outputPath: string;
};

export async function archiveContainerFiles({
  containerId,
  containerPath,
  outputPath,
}: ArchiveFilesParams): Promise<void> {
  const docker = getDockerClient();
  const container = docker.getContainer(containerId);

  // container.getArchive returns a tar stream of the directory/file
  const tarStream = (await container.getArchive({
    path: containerPath,
  })) as NodeJS.ReadableStream;

  const gzip = zlib.createGzip({ level: 6 });
  const fileOut = fs.createWriteStream(outputPath);

  await pipeline(tarStream, gzip, fileOut);
}
