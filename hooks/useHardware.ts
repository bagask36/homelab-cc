import useSWR from "swr";

import { fetchMonitoring } from "@/lib/api/fetch-monitoring";
import type { HardwareResponse } from "@/types/hardware";

export function useHardware() {
  return useSWR<HardwareResponse>("/api/hardware", fetchMonitoring, {
    refreshInterval: 15_000,
    revalidateOnFocus: true,
    keepPreviousData: true,
  });
}
