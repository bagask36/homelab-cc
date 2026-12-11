import useSWR from "swr";

import type {
  AlertEventView,
  AlertRuleView,
  NotificationChannelView,
} from "@/types/notification";

async function fetcher<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.errors?.[0] || "Failed to fetch data");
  }
  return response.json();
}

export function useAlertRules() {
  return useSWR<{ status: string; rules: AlertRuleView[] }>(
    "/api/alerts/rules",
    fetcher,
    { revalidateOnFocus: false }
  );
}

export function useNotificationChannels() {
  return useSWR<{ status: string; channels: NotificationChannelView[] }>(
    "/api/notifications/channels",
    fetcher,
    { refreshInterval: 30_000 }
  );
}

export function useAlertHistory(take = 50) {
  return useSWR<{ status: string; events: AlertEventView[] }>(
    `/api/alerts/history?take=${take}`,
    fetcher,
    { refreshInterval: 30_000 }
  );
}

export async function sendJson(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown
): Promise<unknown> {
  const response = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.errors?.join(" · ") || "Request failed");
  }
  return data;
}
