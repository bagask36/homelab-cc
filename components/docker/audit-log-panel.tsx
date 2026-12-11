"use client";

import { useEffect, useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  RefreshCwIcon,
  SearchIcon,
} from "lucide-react";

import { DashboardPanel } from "@/components/dashboard/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuditLogs } from "@/hooks/useAuditLogs";
import { cn } from "@/lib/utils";
import {
  auditActionLabel,
  auditCategories,
  isAuditCategory,
  type AuditCategory,
} from "@/types/audit";

const PAGE_SIZES = [10, 25, 50, 100] as const;

type StatusFilter = "all" | "success" | "failed";

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "success", label: "Success" },
  { value: "failed", label: "Failed" },
];

const selectClass =
  "h-9 rounded-xl border border-input bg-background/60 px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function formatDateTime(iso: string) {
  const date = new Date(iso);
  return {
    date: date.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
    }),
    time: date.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  };
}

export function AuditLogPanel() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<AuditCategory | undefined>();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, error, isLoading, isValidating, mutate } = useAuditLogs({
    page,
    pageSize,
    q: query,
    category,
    status: status === "all" ? undefined : status,
    sort,
  });

  const logs = data?.logs ?? [];
  const total = data?.total ?? logs.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, pageCount);
  const from = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const to = Math.min(currentPage * pageSize, total);
  const hasFilters = Boolean(query.trim() || category || status !== "all");

  function resetFilters() {
    setSearch("");
    setQuery("");
    setCategory(undefined);
    setStatus("all");
    setPage(1);
  }

  return (
    <DashboardPanel
      title="Audit log"
      description="Every control action taken from Homelab CC"
    >
      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="relative w-full xl:max-w-xs">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search audit log"
            placeholder="Search target, user or message…"
            className="h-9 rounded-xl pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by area"
            className={selectClass}
            value={category ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              setCategory(isAuditCategory(value) ? value : undefined);
              setPage(1);
            }}
          >
            <option value="">All areas</option>
            {auditCategories.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <div
            className="inline-flex gap-1 rounded-xl border border-border bg-background/60 p-1"
            role="group"
            aria-label="Filter by result"
          >
            {STATUS_FILTERS.map((option) => (
              <Button
                key={option.value}
                type="button"
                size="xs"
                variant="ghost"
                aria-pressed={status === option.value}
                className={cn(
                  "h-7 rounded-lg px-2.5 text-xs",
                  status === option.value
                    ? "bg-primary/15 text-primary hover:bg-primary/20"
                    : "text-muted-foreground"
                )}
                onClick={() => {
                  setStatus(option.value);
                  setPage(1);
                }}
              >
                {option.label}
              </Button>
            ))}
          </div>
          {hasFilters && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 rounded-xl text-xs text-muted-foreground"
              onClick={resetFilters}
            >
              Clear filters
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9 rounded-xl"
            onClick={() => void mutate()}
          >
            <RefreshCwIcon className={cn(isValidating && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {error && !data ? (
        <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
          Audit log unavailable. {error.message}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-muted/30">
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium" aria-sort={sort === "desc" ? "descending" : "ascending"}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 hover:text-foreground"
                      onClick={() => {
                        setSort((value) => (value === "desc" ? "asc" : "desc"));
                        setPage(1);
                      }}
                    >
                      Time
                      {sort === "desc" ? (
                        <ArrowDownIcon className="size-3.5" />
                      ) : (
                        <ArrowUpIcon className="size-3.5" />
                      )}
                    </button>
                  </th>
                  <th className="px-4 py-2.5 font-medium">Action</th>
                  <th className="px-4 py-2.5 font-medium">Target</th>
                  <th className="px-4 py-2.5 font-medium">User</th>
                  <th className="px-4 py-2.5 font-medium">Result</th>
                  <th className="px-4 py-2.5 font-medium">Message</th>
                </tr>
              </thead>
              <tbody
                className={cn(
                  "transition-opacity",
                  isValidating && data && "opacity-60"
                )}
              >
                {logs.length > 0 ? (
                  logs.map((entry) => {
                    const when = formatDateTime(entry.timestamp);
                    return (
                      <tr
                        key={entry.id}
                        className="border-b border-border/70 last:border-b-0 hover:bg-muted/20"
                      >
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <p className="font-mono text-xs">{when.time}</p>
                          <p className="text-xs text-muted-foreground">
                            {when.date}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium">
                            {auditActionLabel(entry.action)}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {entry.action}
                          </p>
                        </td>
                        <td className="max-w-[220px] px-4 py-2.5">
                          <p
                            className="truncate"
                            title={entry.targetName ?? entry.target}
                          >
                            {entry.targetName ?? entry.target}
                          </p>
                          {entry.targetName &&
                            entry.targetName !== entry.target && (
                              <p
                                className="truncate font-mono text-[11px] text-muted-foreground"
                                title={entry.target}
                              >
                                {entry.target}
                              </p>
                            )}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {entry.username}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge
                            variant={entry.success ? "secondary" : "destructive"}
                          >
                            {entry.success ? "Success" : "Failed"}
                          </Badge>
                        </td>
                        <td className="max-w-[280px] px-4 py-2.5 text-xs text-muted-foreground">
                          <p className="line-clamp-2" title={entry.message ?? ""}>
                            {entry.message || "—"}
                          </p>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-xs text-muted-foreground"
                    >
                      {isLoading
                        ? "Loading audit log…"
                        : hasFilters
                          ? "No entries match these filters"
                          : "No control actions recorded yet"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 border-t border-border bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span>
                {total > 0
                  ? `Showing ${from}–${to} of ${total.toLocaleString()}`
                  : "0 entries"}
              </span>
              <label className="flex items-center gap-1.5">
                Rows
                <select
                  className="h-7 rounded-lg border border-input bg-background/60 px-2 text-xs text-foreground"
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                  }}
                >
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="First page"
                disabled={currentPage <= 1}
                onClick={() => setPage(1)}
              >
                <ChevronsLeftIcon />
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="Previous page"
                disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}
              >
                <ChevronLeftIcon />
              </Button>
              <span className="px-2 font-mono">
                {currentPage} / {pageCount}
              </span>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="Next page"
                disabled={currentPage >= pageCount}
                onClick={() => setPage(currentPage + 1)}
              >
                <ChevronRightIcon />
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="Last page"
                disabled={currentPage >= pageCount}
                onClick={() => setPage(pageCount)}
              >
                <ChevronsRightIcon />
              </Button>
            </div>
          </div>
        </div>
      )}
    </DashboardPanel>
  );
}
