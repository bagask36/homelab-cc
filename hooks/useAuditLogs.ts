import useSWR, { useSWRConfig } from "swr";

import type { AuditCategory, AuditLogsResponse } from "@/types/audit";

const AUDIT_ENDPOINT = "/api/audit";

export type AuditLogParams = {
  page: number;
  pageSize: number;
  q?: string;
  category?: AuditCategory;
  status?: "success" | "failed";
  sort?: "asc" | "desc";
};

async function fetchAuditLogs(url: string): Promise<AuditLogsResponse> {
  const response = await fetch(url, { credentials: "same-origin" });

  if (!response.ok) {
    throw new Error("Failed to load audit logs");
  }

  return response.json() as Promise<AuditLogsResponse>;
}

export function auditLogsKey(params: AuditLogParams): string {
  const search = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
  });
  if (params.q?.trim()) search.set("q", params.q.trim());
  if (params.category) search.set("category", params.category);
  if (params.status) search.set("status", params.status);
  if (params.sort) search.set("sort", params.sort);
  return `${AUDIT_ENDPOINT}?${search.toString()}`;
}

export function useAuditLogs(params: AuditLogParams) {
  return useSWR<AuditLogsResponse>(auditLogsKey(params), fetchAuditLogs, {
    revalidateOnFocus: true,
    keepPreviousData: true,
  });
}

/** Revalidates every audit log query, whatever its page or filters. */
export function useRefreshAuditLogs() {
  const { mutate } = useSWRConfig();
  return () =>
    mutate(
      (key) => typeof key === "string" && key.startsWith(`${AUDIT_ENDPOINT}?`)
    );
}
