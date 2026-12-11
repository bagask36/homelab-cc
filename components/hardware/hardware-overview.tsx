"use client";

import {
  CpuIcon,
  HardDriveIcon,
  ShieldCheckIcon,
  ThermometerIcon,
} from "lucide-react";

import { DashboardPanel } from "@/components/dashboard/panel";
import {
  SummaryCard,
  type SummaryTone,
} from "@/components/dashboard/summary-card";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { useHardware } from "@/hooks/useHardware";
import { formatBytesCompact } from "@/lib/monitoring/format";
import { cn } from "@/lib/utils";
import type { DiskHealth } from "@/types/hardware";

function tempTone(
  value: number | null,
  warn: number,
  crit: number
): SummaryTone {
  if (value === null) return "neutral";
  if (value >= crit) return "rose";
  if (value >= warn) return "amber";
  return "teal";
}

function formatTemp(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : `${Math.round(value)}°C`;
}

function formatHours(hours: number | null) {
  if (hours === null) return "—";
  if (hours < 48) return `${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 730) return `${days} d`;
  return `${(days / 365).toFixed(1)} y`;
}

export function HardwareOverview() {
  const { data, error, isLoading } = useHardware();
  const disks = data?.disks ?? [];
  const cpuTemp = data?.cpu.main ?? data?.cpu.max ?? null;
  const hottestDisk = disks.reduce<DiskHealth | null>(
    (hottest, disk) =>
      disk.temperature !== null &&
      (hottest?.temperature ?? -Infinity) < disk.temperature
        ? disk
        : hottest,
    null
  );
  const failing = disks.filter((disk) => disk.smart === "failed").length;
  const passed = disks.filter((disk) => disk.smart === "passed").length;
  const loading = isLoading && !data;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Hardware</h2>
        <p className="text-sm text-muted-foreground">
          Temperatures and disk health (SMART)
        </p>
      </div>

      {error && !data && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Unable to read hardware sensors. {error.message}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="CPU temperature"
          value={loading ? "…" : formatTemp(cpuTemp)}
          subtitle={
            data?.cpu.max ? `Max ${formatTemp(data.cpu.max)}` : "Package sensor"
          }
          icon={CpuIcon}
          tone={tempTone(cpuTemp, 80, 90)}
        />
        <SummaryCard
          title="Hottest disk"
          value={loading ? "…" : formatTemp(hottestDisk?.temperature)}
          subtitle={hottestDisk ? hottestDisk.model : "No disk sensor"}
          icon={ThermometerIcon}
          tone={tempTone(hottestDisk?.temperature ?? null, 55, 65)}
        />
        <SummaryCard
          title="SMART health"
          value={
            loading
              ? "…"
              : !data?.smartAvailable
                ? "Unavailable"
                : failing > 0
                  ? `${failing} failing`
                  : `${passed}/${disks.length} OK`
          }
          subtitle={data?.smartMessage ?? "Checked every 5 minutes"}
          icon={ShieldCheckIcon}
          tone={
            !data?.smartAvailable ? "neutral" : failing > 0 ? "rose" : "teal"
          }
        />
        <SummaryCard
          title="Disks"
          value={loading ? "…" : String(disks.length)}
          subtitle={formatBytesCompact(
            disks.reduce((sum, disk) => sum + (disk.sizeBytes ?? 0), 0)
          )}
          icon={HardDriveIcon}
          tone="indigo"
        />
      </section>

      <DashboardPanel
        title="Disks"
        description="SMART status, temperature and wear. Sleeping disks are not woken."
      >
        {disks.length > 0 ? (
          <ul className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {disks.map((disk) => (
              <DiskCard key={disk.device} disk={disk} />
            ))}
          </ul>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
            <p className="text-sm text-muted-foreground">
              {loading
                ? "Reading disks…"
                : (data?.smartMessage ?? "No disks found")}
            </p>
            {!loading && !data?.smartAvailable && (
              <p className="mx-auto mt-2 max-w-lg text-xs text-muted-foreground">
                SMART needs <code className="font-mono">smartctl</code> and
                access to your disks. See “Disk health (SMART)” in the README
                for the Docker Compose settings.
              </p>
            )}
          </div>
        )}
      </DashboardPanel>

      <DashboardPanel
        title="Temperature sensors"
        description="All hwmon sensors the host exposes"
      >
        {data?.sensors && data.sensors.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {data.sensors.map((sensor, index) => (
              <li
                key={`${sensor.name}-${sensor.label}-${index}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{sensor.label}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {sensor.name}
                  </p>
                </div>
                <span
                  className={cn(
                    "font-mono text-sm font-medium",
                    sensor.temperature >= 85
                      ? "text-chart-5"
                      : sensor.temperature >= 70
                        ? "text-chart-4"
                        : "text-foreground"
                  )}
                >
                  {formatTemp(sensor.temperature)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">
            {loading ? "Reading sensors…" : "No temperature sensors found"}
          </p>
        )}
      </DashboardPanel>
    </div>
  );
}

function DiskCard({ disk }: { disk: DiskHealth }) {
  const level =
    disk.smart === "failed"
      ? "critical"
      : (disk.badSectors ?? 0) > 0 || (disk.mediaErrors ?? 0) > 0
        ? "warning"
        : disk.smart === "passed"
          ? "healthy"
          : "unknown";
  const label =
    disk.smart === "failed"
      ? "Failing"
      : level === "warning"
        ? "Errors"
        : disk.standby
          ? "Standby"
          : disk.smart === "passed"
            ? "Healthy"
            : "Unknown";

  return (
    <li
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-border bg-background/40 p-4",
        level === "critical" && "border-chart-5/40",
        level === "warning" && "border-chart-4/40"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{disk.model}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {disk.device} · {disk.protocol.toUpperCase()}
            {disk.sizeBytes ? ` · ${formatBytesCompact(disk.sizeBytes)}` : ""}
          </p>
        </div>
        <StatusIndicator
          status={level}
          label={label}
          variant="pill"
          className="shrink-0"
        />
      </div>

      <dl className="grid grid-cols-3 gap-3 text-xs">
        <div>
          <dt className="text-muted-foreground">Temperature</dt>
          <dd
            className={cn(
              "font-mono text-sm",
              (disk.temperature ?? 0) >= 65
                ? "text-chart-5"
                : (disk.temperature ?? 0) >= 55
                  ? "text-chart-4"
                  : ""
            )}
          >
            {formatTemp(disk.temperature)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Powered on</dt>
          <dd className="font-mono text-sm">
            {formatHours(disk.powerOnHours)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">
            {disk.protocol === "nvme" ? "Wear" : "Bad sectors"}
          </dt>
          <dd className="font-mono text-sm">
            {disk.protocol === "nvme"
              ? disk.percentageUsed !== null
                ? `${disk.percentageUsed}%`
                : "—"
              : (disk.badSectors ?? "—")}
          </dd>
        </div>
      </dl>

      {disk.protocol === "nvme" && disk.percentageUsed !== null && (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="NVMe endurance used"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={disk.percentageUsed}
        >
          <div
            className={cn(
              "h-full rounded-full",
              disk.percentageUsed >= 90
                ? "bg-chart-5"
                : disk.percentageUsed >= 70
                  ? "bg-chart-4"
                  : "bg-chart-1"
            )}
            style={{ width: `${Math.min(100, disk.percentageUsed)}%` }}
          />
        </div>
      )}

      {(disk.message || disk.serial) && (
        <p className="truncate font-mono text-[11px] text-muted-foreground">
          {disk.message ?? `S/N ${disk.serial}`}
        </p>
      )}
    </li>
  );
}
