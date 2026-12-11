import { createReadStream, createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

import {
  localConfigSchema,
  s3ConfigSchema,
  type LocalConfig,
  type OffsiteTargetType,
  type S3Config,
} from "@/types/offsite";

export type OffsiteTargetLike = {
  type: OffsiteTargetType;
  config: unknown;
};

export interface OffsiteStorage {
  /** Uploads a local file and returns the stored size. */
  put(localPath: string, key: string): Promise<number>;
  /** Downloads `key` into `localPath`. */
  get(key: string, localPath: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** Writes, reads back and deletes a small probe object. */
  test(): Promise<void>;
}

/** Keys always use forward slashes and never escape the target root. */
export function safeKey(...parts: string[]): string {
  return parts
    .flatMap((part) => part.split("/"))
    .map((part) => part.trim())
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");
}

function s3Storage(config: S3Config): OffsiteStorage {
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint || undefined,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  const fullKey = (key: string) => safeKey(config.prefix, key);

  async function put(localPath: string, key: string) {
    const stat = await fs.stat(localPath);
    const upload = new Upload({
      client,
      params: {
        Bucket: config.bucket,
        Key: fullKey(key),
        Body: createReadStream(localPath),
        ContentLength: stat.size,
      },
      // 16 MiB parts keep memory bounded for large archives.
      partSize: 16 * 1024 * 1024,
      queueSize: 2,
    });
    await upload.done();
    return stat.size;
  }

  async function get(key: string, localPath: string) {
    const response = await client.send(
      new GetObjectCommand({ Bucket: config.bucket, Key: fullKey(key) })
    );
    if (!response.Body) throw new Error(`Object ${key} has no body`);
    await pipeline(response.Body as Readable, createWriteStream(localPath));
  }

  async function remove(key: string) {
    await client.send(
      new DeleteObjectCommand({ Bucket: config.bucket, Key: fullKey(key) })
    );
  }

  return {
    put,
    get,
    delete: remove,
    async test() {
      await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
      const probe = path.join(
        await fs.mkdtemp(path.join(os.tmpdir(), "hcc-")),
        "probe.txt"
      );
      await fs.writeFile(probe, `homelab-cc offsite test ${new Date().toISOString()}\n`);
      const key = `.homelab-cc-probe-${Date.now()}.txt`;
      try {
        await put(probe, key);
        await remove(key);
      } finally {
        await fs.rm(path.dirname(probe), { recursive: true, force: true });
      }
    },
  };
}

function localStorage(config: LocalConfig): OffsiteStorage {
  const root = path.resolve(config.path);
  const resolve = (key: string) => {
    const full = path.resolve(root, safeKey(key));
    if (full !== root && !full.startsWith(`${root}${path.sep}`)) {
      throw new Error("Key escapes the target folder");
    }
    return full;
  };

  async function put(localPath: string, key: string) {
    const destination = resolve(key);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    const partial = `${destination}.partial`;
    await pipeline(createReadStream(localPath), createWriteStream(partial));
    await fs.rename(partial, destination);
    return (await fs.stat(destination)).size;
  }

  return {
    put,
    async get(key, localPath) {
      await pipeline(createReadStream(resolve(key)), createWriteStream(localPath));
    },
    async delete(key) {
      await fs.rm(resolve(key), { force: true });
    },
    async test() {
      const stat = await fs.stat(root).catch(() => null);
      if (!stat?.isDirectory()) {
        throw new Error(
          `${root} does not exist or is not a folder (is it mounted into the container?)`
        );
      }
      const probe = path.join(root, `.homelab-cc-probe-${Date.now()}`);
      await fs.writeFile(probe, "ok");
      await fs.rm(probe, { force: true });
    },
  };
}

export function getOffsiteStorage(target: OffsiteTargetLike): OffsiteStorage {
  switch (target.type) {
    case "S3":
      return s3Storage(s3ConfigSchema.parse(target.config));
    case "LOCAL":
      return localStorage(localConfigSchema.parse(target.config));
  }
}

export function describeOffsiteTarget(target: OffsiteTargetLike): string {
  if (target.type === "S3") {
    const parsed = s3ConfigSchema.safeParse(target.config);
    if (!parsed.success) return "s3 (invalid config)";
    const host = parsed.data.endpoint
      ? new URL(parsed.data.endpoint).host
      : `aws ${parsed.data.region}`;
    return `s3://${safeKey(parsed.data.bucket, parsed.data.prefix)} · ${host}`;
  }
  const parsed = localConfigSchema.safeParse(target.config);
  return parsed.success ? parsed.data.path : "folder (invalid config)";
}
