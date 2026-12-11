import useSWR from "swr";

import type { BackupHistory, BackupJob } from "@/lib/backup/types";
import type { OffsiteTargetView, RestoreRunView } from "@/types/offsite";

export type BackupJobWithHistory = BackupJob & {
  lastHistory?: BackupHistory | null;
};

export type BackupHistoryUpload = {
  id: string;
  targetId: string;
  status: "PENDING" | "UPLOADING" | "SUCCESS" | "FAILED";
  error: string | null;
  completedAt: string | null;
  target: { name: string };
};

export type BackupHistoryWithJob = BackupHistory & {
  job: {
    id: string;
    name: string;
    containerName: string;
    backupType: string;
    databaseType: string;
    filePath: string | null;
  };
  uploads: BackupHistoryUpload[];
};

type JobsResponse = {
  status: string;
  jobs: BackupJobWithHistory[];
  errors?: string[];
};

type HistoryResponse = {
  status: string;
  history: BackupHistoryWithJob[];
  errors?: string[];
};

async function fetcher<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(
      errorData.errors?.[0] || errorData.message || "Failed to fetch data"
    );
  }
  return response.json();
}

export function useBackupJobs() {
  const { data, error, isLoading, mutate } = useSWR<JobsResponse>(
    "/api/backups/jobs",
    fetcher,
    {
      refreshInterval: 15_000,
      revalidateOnFocus: true,
    }
  );

  return {
    jobs: data?.jobs ?? [],
    error,
    isLoading,
    mutate,
  };
}

export function useBackupHistory(limit = 50) {
  const { data, error, isLoading, mutate } = useSWR<HistoryResponse>(
    `/api/backups/history?take=${limit}`,
    fetcher,
    {
      refreshInterval: 15_000,
      revalidateOnFocus: true,
    }
  );

  return {
    history: data?.history ?? [],
    error,
    isLoading,
    mutate,
  };
}

export function useOffsiteTargets() {
  return useSWR<{ status: string; targets: OffsiteTargetView[] }>(
    "/api/backups/offsite/targets",
    fetcher,
    { refreshInterval: 30_000 }
  );
}

export function useRestoreRuns(active: boolean) {
  return useSWR<{ status: string; runs: RestoreRunView[] }>(
    "/api/backups/restores",
    fetcher,
    { refreshInterval: active ? 1_500 : 30_000 }
  );
}
