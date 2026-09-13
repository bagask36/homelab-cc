"use client";

import { useEffect, useState } from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FolderIcon,
  FolderOpenIcon,
  FileIcon,
  HardDriveIcon,
  ArrowUpIcon,
  RotateCwIcon,
  XIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBytesCompact, formatPercent } from "@/lib/monitoring/format";
import { cn } from "@/lib/utils";
import type {
  DirectoryBreakdownResponse,
  DirectoryEntry,
} from "@/types/storage";

type DirectoryExplorerProps = {
  mount: string;
  onClose?: () => void;
};

export function DirectoryExplorer({ mount, onClose }: DirectoryExplorerProps) {
  const [currentPath, setCurrentPath] = useState(mount);
  const [data, setData] = useState<DirectoryBreakdownResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Expanded subtrees for nested view
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());

  // Reset current path when mount changes
  useEffect(() => {
    setCurrentPath(mount);
    setExpandedPaths(new Set());
  }, [mount]);

  async function loadDirectory(path: string, refresh = false) {
    if (refresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const res = await fetch(
        `/api/storage/directories?path=${encodeURIComponent(
          path
        )}&mount=${encodeURIComponent(mount)}${refresh ? "&refresh=1" : ""}`
      );
      const json = (await res.json()) as DirectoryBreakdownResponse;

      if (!res.ok || json.status === "unavailable") {
        throw new Error(json.errors?.[0] ?? "Failed to scan directory");
      }

      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error scanning directory");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadDirectory(currentPath);
  }, [currentPath, mount]);

  function handleNavigate(path: string) {
    setCurrentPath(path);
  }

  function handleGoUp() {
    if (currentPath === "/" || currentPath === mount) return;
    const parts = currentPath.split("/").filter(Boolean);
    parts.pop();
    const parent = "/" + parts.join("/");
    setCurrentPath(parent || "/");
  }

  function toggleExpand(itemPath: string) {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(itemPath)) {
        next.delete(itemPath);
      } else {
        next.add(itemPath);
      }
      return next;
    });
  }

  // Generate breadcrumb elements
  const breadcrumbParts = currentPath.split("/").filter(Boolean);

  return (
    <div className="rounded-xl border border-border bg-card/60 shadow-sm backdrop-blur-xs">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <button
            onClick={() => handleNavigate(mount)}
            className="flex items-center gap-1 font-medium text-foreground transition-colors hover:text-primary"
            title="Go to mount root"
          >
            <HardDriveIcon className="size-4 text-primary" />
            <span>{mount === "/" ? "Root (/)" : mount}</span>
          </button>

          {breadcrumbParts.map((part, index) => {
            const subPath = "/" + breadcrumbParts.slice(0, index + 1).join("/");
            const isLast = index === breadcrumbParts.length - 1;

            return (
              <div key={subPath} className="flex items-center gap-1.5">
                <span className="text-muted-foreground">/</span>
                <button
                  onClick={() => handleNavigate(subPath)}
                  disabled={isLast}
                  className={cn(
                    "rounded px-1 py-0.5 transition-colors",
                    isLast
                      ? "font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {part}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {currentPath !== mount && currentPath !== "/" && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleGoUp}
              title="Go up one folder"
              className="h-8 gap-1 text-xs"
            >
              <ArrowUpIcon className="size-3.5" />
              <span>Up</span>
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadDirectory(currentPath, true)}
            disabled={loading || refreshing}
            title="Refresh directory scan"
            className="h-8 gap-1 text-xs"
          >
            <RotateCwIcon
              className={cn("size-3.5", refreshing && "animate-spin")}
            />
            <span>Refresh</span>
          </Button>

          {onClose && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              title="Close folder explorer"
            >
              <XIcon className="size-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Overview stats for current folder */}
      {data && !loading && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 bg-muted/20 px-4 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            <span>
              Items: <strong className="text-foreground">{data.items.length}</strong>
            </span>
            <span>·</span>
            <span>
              Scanned Total:{" "}
              <strong className="text-foreground">
                {formatBytesCompact(data.totalScannedSize)}
              </strong>
            </span>
          </div>
          {data.items.length > 0 && data.items[0].isDir && data.items[0].size > 0 && (
            <div className="flex items-center gap-1.5">
              <span>Largest:</span>
              <button
                onClick={() => handleNavigate(data.items[0].path)}
                className="font-medium text-primary hover:underline"
              >
                {data.items[0].name} ({formatBytesCompact(data.items[0].size)})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Directory listing content */}
      <div className="p-4">
        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-2 py-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center justify-between rounded-lg border border-border/40 p-2.5"
              >
                <div className="flex items-center gap-2">
                  <Skeleton className="size-4 rounded" />
                  <Skeleton className="h-4 w-32" />
                </div>
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </div>
        ) : data?.items && data.items.length > 0 ? (
          <div className="divide-y divide-border/40 overflow-hidden rounded-lg border border-border">
            {data.items.map((item) => (
              <DirectoryRow
                key={item.path}
                item={item}
                mount={mount}
                depth={0}
                isExpanded={expandedPaths.has(item.path)}
                onToggleExpand={() => toggleExpand(item.path)}
                onNavigate={handleNavigate}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-muted-foreground">
            <FolderOpenIcon className="mb-2 size-8 opacity-40" />
            <p>Directory is empty or contains no accessible files.</p>
          </div>
        )}
      </div>
    </div>
  );
}

type DirectoryRowProps = {
  item: DirectoryEntry;
  mount: string;
  depth: number;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onNavigate: (path: string) => void;
};

function DirectoryRow({
  item,
  mount,
  depth,
  isExpanded,
  onToggleExpand,
  onNavigate,
}: DirectoryRowProps) {
  const [subData, setSubData] = useState<DirectoryBreakdownResponse | null>(
    null
  );
  const [subLoading, setSubLoading] = useState(false);
  const [subExpandedPaths, setSubExpandedPaths] = useState<Set<string>>(
    new Set()
  );

  useEffect(() => {
    if (isExpanded && !subData && item.isDir) {
      setSubLoading(true);
      fetch(
        `/api/storage/directories?path=${encodeURIComponent(
          item.path
        )}&mount=${encodeURIComponent(mount)}`
      )
        .then((res) => res.json())
        .then((json: DirectoryBreakdownResponse) => {
          if (json.status === "ok") {
            setSubData(json);
          }
        })
        .catch(() => {})
        .finally(() => setSubLoading(false));
    }
  }, [isExpanded, item.path, item.isDir, mount, subData]);

  const toggleSubExpand = (childPath: string) => {
    setSubExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(childPath)) {
        next.delete(childPath);
      } else {
        next.add(childPath);
      }
      return next;
    });
  };

  return (
    <div className="group bg-card transition-colors hover:bg-muted/30">
      <div
        className="flex items-center justify-between gap-3 px-3 py-2.5 sm:px-4"
        style={{ paddingLeft: `${Math.max(12, depth * 24 + 12)}px` }}
      >
        {/* Left: Expand button + Icon + Name */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {item.isDir ? (
            <button
              onClick={onToggleExpand}
              className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={isExpanded ? "Collapse" : "Expand"}
            >
              {isExpanded ? (
                <ChevronDownIcon className="size-3.5" />
              ) : (
                <ChevronRightIcon className="size-3.5" />
              )}
            </button>
          ) : (
            <div className="size-5 shrink-0" />
          )}

          {item.isDir ? (
            <FolderIcon
              className={cn(
                "size-4 shrink-0",
                item.size > 10 * 1024 ** 3
                  ? "text-destructive"
                  : item.size > 1024 ** 3
                  ? "text-amber-500"
                  : "text-primary"
              )}
            />
          ) : (
            <FileIcon className="size-4 shrink-0 text-muted-foreground" />
          )}

          {item.isDir ? (
            <button
              onClick={() => onNavigate(item.path)}
              className="truncate text-left text-sm font-medium text-foreground hover:text-primary hover:underline"
              title={`Open ${item.path}`}
            >
              {item.name}
            </button>
          ) : (
            <span className="truncate text-sm text-foreground/90">
              {item.name}
            </span>
          )}
        </div>

        {/* Right: Space indicator + Size */}
        <div className="flex shrink-0 items-center gap-3">
          <div className="hidden w-32 flex-col items-end sm:flex">
            <div className="flex w-full items-center justify-between text-[11px] text-muted-foreground">
              <span>{formatPercent(item.percentOfParent)}</span>
              <span className="font-mono font-medium text-foreground">
                {formatBytesCompact(item.size)}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full bg-primary transition-all",
                  item.percentOfParent >= 50 && "bg-destructive",
                  item.percentOfParent >= 25 &&
                    item.percentOfParent < 50 &&
                    "bg-amber-500"
                )}
                style={{
                  width: `${Math.min(item.percentOfParent, 100)}%`,
                }}
              />
            </div>
          </div>

          <span className="w-18 text-right font-mono text-xs font-semibold sm:hidden">
            {formatBytesCompact(item.size)}
          </span>

          {item.isDir && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onNavigate(item.path)}
              className="h-6 text-[11px] text-muted-foreground hover:text-foreground"
            >
              Open
            </Button>
          )}
        </div>
      </div>

      {/* Recursive Subtree (Nested view) */}
      {isExpanded && item.isDir && (
        <div className="border-t border-border/30 bg-muted/15">
          {subLoading ? (
            <div className="space-y-1.5 py-2 pl-8 pr-4">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-32" />
            </div>
          ) : subData?.items && subData.items.length > 0 ? (
            <div className="divide-y divide-border/30">
              {subData.items.map((subItem) => (
                <DirectoryRow
                  key={subItem.path}
                  item={subItem}
                  mount={mount}
                  depth={depth + 1}
                  isExpanded={subExpandedPaths.has(subItem.path)}
                  onToggleExpand={() => toggleSubExpand(subItem.path)}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          ) : (
            <div className="py-2 pl-10 text-xs text-muted-foreground">
              No subdirectories or files
            </div>
          )}
        </div>
      )}
    </div>
  );
}
