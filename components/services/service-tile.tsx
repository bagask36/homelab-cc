import { StatusIndicator } from "@/components/shared/status-indicator";
import { cn } from "@/lib/utils";
import {
  serviceStatusLabel,
  serviceStatusToLevel,
  type ServiceHealth,
} from "@/types/service";

export function ServiceGrid({ services }: { services: ServiceHealth[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {services.map((service) => (
        <ServiceTile key={service.id} service={service} />
      ))}
    </ul>
  );
}

function ServiceTile({ service }: { service: ServiceHealth }) {
  const level = serviceStatusToLevel(service.status);

  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-background/40 p-4",
        level === "critical" && "border-chart-5/30",
        level === "warning" && "border-chart-4/30"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="truncate text-sm font-semibold">{service.name}</p>
        <StatusIndicator
          status={level}
          label={serviceStatusLabel(service.status)}
          variant="pill"
          className="shrink-0"
        />
      </div>
      <p
        className="line-clamp-2 min-h-8 text-xs text-muted-foreground"
        title={service.message}
      >
        {service.message}
      </p>
      <p className="font-mono text-xs">
        <span className="text-muted-foreground">Response </span>
        {service.responseTimeMs !== null ? `${service.responseTimeMs} ms` : "—"}
      </p>
    </li>
  );
}
