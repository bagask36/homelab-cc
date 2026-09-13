import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";

import { directoryBreakdownResponseSchema } from "@/types/storage";

export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);

// 30 seconds cache to make browsing nested folders instantaneous
type CacheEntry = {
  expiresAt: number;
  data: unknown;
};
const dirCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 30_000;

function getHostFsRoot(): string {
  const raw = process.env.HOST_FS_ROOT?.trim() ?? "";
  if (!raw || raw === "/") return "";
  return raw.replace(/\/$/, "");
}

const FORBIDDEN_PATHS = new Set([
  "/proc",
  "/sys",
  "/dev",
  "/run",
]);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawPath = searchParams.get("path")?.trim() || "/";
  const mount = searchParams.get("mount")?.trim() || "/";
  const forceRefresh = searchParams.get("refresh") === "1";

  // Prevent path traversal
  const normalizedPath = path.posix.normalize(rawPath);
  if (
    normalizedPath.includes("..") ||
    normalizedPath.includes("\0") ||
    !normalizedPath.startsWith("/")
  ) {
    return NextResponse.json(
      { status: "unavailable", errors: ["Invalid directory path"] },
      { status: 400 }
    );
  }

  // Prevent reading kernel virtual filesystems
  if (
    FORBIDDEN_PATHS.has(normalizedPath) ||
    [...FORBIDDEN_PATHS].some((p) => normalizedPath.startsWith(`${p}/`))
  ) {
    return NextResponse.json(
      {
        status: "unavailable",
        errors: ["Access to system virtual filesystems (/proc, /sys, /dev) is restricted"],
      },
      { status: 400 }
    );
  }

  const cacheKey = `${mount}:${normalizedPath}`;
  if (!forceRefresh) {
    const cached = dirCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(cached.data);
    }
  }

  const hostRoot = getHostFsRoot();
  const realFsPath = hostRoot
    ? path.posix.join(hostRoot, normalizedPath)
    : normalizedPath;

  try {
    const stat = await fs.stat(realFsPath);
    if (!stat.isDirectory()) {
      return NextResponse.json(
        { status: "unavailable", errors: ["Path is not a directory"] },
        { status: 400 }
      );
    }

    const dirents = await fs.readdir(realFsPath, { withFileTypes: true });

    // Filter out forbidden or virtual directory items
    const validEntries = dirents.filter((entry) => {
      if (entry.name.startsWith(".")) {
        // Skip hidden dotfiles
        return false;
      }
      const childDisplayPath = path.posix.join(normalizedPath, entry.name);
      if (FORBIDDEN_PATHS.has(childDisplayPath)) {
        return false;
      }
      return true;
    });

    // Subdirectories size lookup using `du -d 1 -k -x`
    const subdirs = validEntries.filter((e) => e.isDirectory());
    const files = validEntries.filter((e) => e.isFile() || e.isSymbolicLink());

    const dirSizes = new Map<string, number>();

    if (subdirs.length > 0) {
      try {
        // du -d 1 -k -x: max-depth 1, kilobytes, don't traverse different filesystems (-x)
        const { stdout } = await execFileAsync(
          "du",
          ["-d", "1", "-k", "-x", realFsPath],
          { timeout: 8000 }
        );

        for (const line of stdout.split("\n")) {
          const parts = line.trim().split(/\s+/);
          if (parts.length >= 2) {
            const kb = parseInt(parts[0], 10);
            const itemPath = parts.slice(1).join(" ");
            if (!isNaN(kb)) {
              dirSizes.set(itemPath, kb * 1024);
            }
          }
        }
      } catch {
        // du might fail or timeout on very large/locked directories; gracefully continue
      }
    }

    // Process files size
    const fileStats = await Promise.allSettled(
      files.map(async (file) => {
        const filePath = path.posix.join(realFsPath, file.name);
        const fileStat = await fs.stat(filePath);
        return { name: file.name, size: fileStat.size };
      })
    );

    const fileSizes = new Map<string, number>();
    for (const res of fileStats) {
      if (res.status === "fulfilled") {
        fileSizes.set(res.value.name, res.value.size);
      }
    }

    const items = validEntries.map((entry) => {
      const childDisplayPath = path.posix.join(normalizedPath, entry.name);
      const childRealFsPath = path.posix.join(realFsPath, entry.name);

      let size = 0;
      if (entry.isDirectory()) {
        size = dirSizes.get(childRealFsPath) ?? 0;
      } else {
        size = fileSizes.get(entry.name) ?? 0;
      }

      return {
        name: entry.name,
        path: childDisplayPath,
        size,
        isDir: entry.isDirectory(),
        hasChildren: entry.isDirectory(),
        percentOfParent: 0,
      };
    });

    // Sort descending by size
    items.sort((a, b) => b.size - a.size);

    const totalScannedSize = items.reduce((sum, item) => sum + item.size, 0);

    for (const item of items) {
      item.percentOfParent =
        totalScannedSize > 0
          ? Math.round((item.size / totalScannedSize) * 1000) / 10
          : 0;
    }

    const response = directoryBreakdownResponseSchema.parse({
      status: "ok",
      path: normalizedPath,
      mount,
      totalScannedSize,
      items,
    });

    dirCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: response,
    });

    return NextResponse.json(response);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to inspect directory";

    return NextResponse.json(
      {
        status: "unavailable",
        path: normalizedPath,
        mount,
        totalScannedSize: 0,
        items: [],
        errors: [message],
      },
      { status: 500 }
    );
  }
}
