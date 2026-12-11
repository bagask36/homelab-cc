"use client";

import { DashboardPanel } from "@/components/dashboard/panel";
import { ServiceGrid } from "@/components/services/service-tile";
import { useServices } from "@/hooks/useServices";

export function ServicesPanel() {
  const { data, error, isLoading } = useServices();

  if (error && !data) {
    return (
      <DashboardPanel title="Services" description="Health check status">
        <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center">
          <p className="text-sm text-muted-foreground">Services unavailable</p>
          <p className="mt-1 text-xs text-muted-foreground">{error.message}</p>
        </div>
      </DashboardPanel>
    );
  }

  const services = data?.services ?? [];

  return (
    <DashboardPanel title="Services" description="Health check status">
      {services.length > 0 ? (
        <ServiceGrid services={services} />
      ) : (
        <p className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground">
          {isLoading ? "Loading services…" : "No service data available"}
        </p>
      )}
    </DashboardPanel>
  );
}
