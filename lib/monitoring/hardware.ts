import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import si from "systeminformation";

import type {
  DiskHealth,
  HardwareResponse,
  TemperatureSensor,
} from "@/types/hardware";

const execFileAsync = promisify(execFile);

const SMART_CACHE_MS = 5 * 60 * 1000;
const SMARTCTL_TIMEOUT_MS = 15_000;
const HWMON_ROOT = "/sys/class/hwmon";

type SmartCache = {
  at: number;
  available: boolean;
  message: string | null;
  disks: DiskHealth[];
};

let smartCache: SmartCache | null = null;
let smartInFlight: Promise<SmartCache> | null = null;

/** smartctl command, optionally prefixed with `sudo -n` (see README). */
function smartctlCommand(): { file: string; prefix: string[] } {
  const binary = process.env.SMARTCTL_PATH || "smartctl";
  if (process.env.SMARTCTL_SUDO === "true") {
    return { file: "sudo", prefix: ["-n", binary] };
  }
  return { file: binary, prefix: [] };
}

async function runSmartctl(args: string[]): Promise<unknown> {
  const { file, prefix } = smartctlCommand();
  try {
    const { stdout } = await execFileAsync(file, [...prefix, ...args, "-j"], {
      timeout: SMARTCTL_TIMEOUT_MS,
      maxBuffer: 4 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch (error) {
    // smartctl uses non-zero exit bits for "disk has problems" while still
    // printing valid JSON, so prefer the output when there is any.
    const stdout = (error as { stdout?: string }).stdout;
    if (stdout && stdout.trim().startsWith("{")) {
      return JSON.parse(stdout);
    }
    throw error;
  }
}

type SmartctlScan = { devices?: { name: string; type?: string }[] };

type SmartctlInfo = {
  device?: { name?: string; protocol?: string };
  model_name?: string;
  model_family?: string;
  serial_number?: string;
  user_capacity?: { bytes?: number };
  smart_status?: { passed?: boolean };
  temperature?: { current?: number };
  power_on_time?: { hours?: number };
  ata_smart_attributes?: { table?: { id: number; raw?: { value?: number } }[] };
  nvme_smart_health_information_log?: {
    temperature?: number;
    percentage_used?: number;
    media_errors?: number;
    power_on_hours?: number;
  };
  smartctl?: { exit_status?: number; messages?: { string: string }[] };
};

function protocolOf(
  info: SmartctlInfo,
  scanType?: string
): DiskHealth["protocol"] {
  const value = (info.device?.protocol ?? scanType ?? "").toLowerCase();
  if (value.includes("nvme")) return "nvme";
  if (value.includes("ata") || value.includes("sat")) return "ata";
  if (value.includes("scsi")) return "scsi";
  return "unknown";
}

export function parseSmartctlInfo(
  device: string,
  info: SmartctlInfo,
  scanType?: string
): DiskHealth {
  const messages = info.smartctl?.messages?.map((m) => m.string) ?? [];
  // Bit 1 (value 2) of the exit status: device open failed / in standby.
  const standby = messages.some((m) => /standby|sleep/i.test(m));
  const nvme = info.nvme_smart_health_information_log;
  const attributes = info.ata_smart_attributes?.table ?? [];
  const rawOf = (id: number) =>
    attributes.find((attr) => attr.id === id)?.raw?.value;
  const badSectorIds = [5, 197, 198];
  const badSectorValues = badSectorIds
    .map(rawOf)
    .filter((value): value is number => typeof value === "number");

  return {
    device,
    model: info.model_name ?? info.model_family ?? device,
    serial: info.serial_number ?? null,
    protocol: protocolOf(info, scanType),
    sizeBytes: info.user_capacity?.bytes ?? null,
    smart:
      info.smart_status?.passed === true
        ? "passed"
        : info.smart_status?.passed === false
          ? "failed"
          : "unknown",
    temperature: info.temperature?.current ?? nvme?.temperature ?? null,
    powerOnHours: info.power_on_time?.hours ?? nvme?.power_on_hours ?? null,
    badSectors:
      badSectorValues.length > 0
        ? badSectorValues.reduce((sum, value) => sum + value, 0)
        : null,
    percentageUsed: nvme?.percentage_used ?? null,
    mediaErrors: nvme?.media_errors ?? null,
    standby,
    message: standby ? "Disk is in standby; not woken for SMART" : null,
  };
}

async function collectSmart(): Promise<SmartCache> {
  let scan: SmartctlScan;
  try {
    scan = (await runSmartctl(["--scan-open"])) as SmartctlScan;
  } catch (error) {
    const code = (error as { code?: string }).code;
    return {
      at: Date.now(),
      available: false,
      message:
        code === "ENOENT"
          ? "smartctl is not installed"
          : `smartctl unavailable: ${
              error instanceof Error
                ? error.message.split("\n")[0]
                : String(error)
            }`,
      disks: [],
    };
  }

  const devices = scan.devices ?? [];
  const disks = await Promise.all(
    devices.map(async (entry) => {
      try {
        const args = ["-i", "-H", "-A", "-n", "standby"];
        if (entry.type) args.push("-d", entry.type);
        args.push(entry.name);
        const info = (await runSmartctl(args)) as SmartctlInfo;
        return parseSmartctlInfo(entry.name, info, entry.type);
      } catch (error) {
        return {
          device: entry.name,
          model: entry.name,
          serial: null,
          protocol: "unknown" as const,
          sizeBytes: null,
          smart: "unknown" as const,
          temperature: null,
          powerOnHours: null,
          badSectors: null,
          percentageUsed: null,
          mediaErrors: null,
          standby: false,
          message:
            error instanceof Error
              ? error.message.split("\n")[0]
              : "Read failed",
        };
      }
    })
  );

  // A sleeping disk returns no data; keep its last reading so its alerts
  // neither vanish (a false "resolved") nor flap while it sleeps.
  const previous = new Map(
    (smartCache?.disks ?? []).map((disk) => [disk.device, disk])
  );
  for (const [index, disk] of disks.entries()) {
    const last = previous.get(disk.device);
    if (disk.standby && last && !last.standby) {
      disks[index] = {
        ...last,
        standby: true,
        message: "Disk is in standby; showing its last reading",
      };
    }
  }

  const allUnreadable =
    disks.length > 0 &&
    disks.every((disk) => disk.smart === "unknown" && !disk.standby);

  return {
    at: Date.now(),
    available: disks.length > 0 && !allUnreadable,
    message:
      disks.length === 0
        ? "smartctl found no disks (does the container have access to /dev?)"
        : allUnreadable
          ? "smartctl could not read any disk (missing permissions?)"
          : null,
    disks,
  };
}

async function getSmart(): Promise<SmartCache> {
  if (smartCache && Date.now() - smartCache.at < SMART_CACHE_MS) {
    return smartCache;
  }
  if (!smartInFlight) {
    smartInFlight = collectSmart()
      .then((result) => {
        smartCache = result;
        return result;
      })
      .finally(() => {
        smartInFlight = null;
      });
  }
  return smartInFlight;
}

/** Reads every hwmon temp*_input, which works without root. */
async function readHwmonSensors(): Promise<TemperatureSensor[]> {
  let entries: string[];
  try {
    entries = await readdir(HWMON_ROOT);
  } catch {
    return [];
  }

  const sensors: TemperatureSensor[] = [];
  await Promise.all(
    entries.map(async (entry) => {
      const dir = path.join(HWMON_ROOT, entry);
      const name = (
        await readFile(path.join(dir, "name"), "utf8").catch(() => entry)
      ).trim();
      const files = await readdir(dir).catch(() => [] as string[]);
      await Promise.all(
        files
          .filter((file) => /^temp\d+_input$/.test(file))
          .map(async (file) => {
            const raw = await readFile(path.join(dir, file), "utf8").catch(
              () => null
            );
            const milli = raw === null ? NaN : Number(raw.trim());
            if (!Number.isFinite(milli) || milli <= 0) return;
            const labelFile = file.replace("_input", "_label");
            const label = (
              await readFile(path.join(dir, labelFile), "utf8").catch(() =>
                file.replace("_input", "")
              )
            ).trim();
            sensors.push({
              name,
              label,
              temperature: Math.round(milli / 100) / 10,
            });
          })
      );
    })
  );

  return sensors.sort((a, b) =>
    a.name === b.name
      ? a.label.localeCompare(b.label)
      : a.name.localeCompare(b.name)
  );
}

function positive(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;
}

export async function getHardwareHealth(): Promise<HardwareResponse> {
  const timestamp = new Date().toISOString();
  const errors: string[] = [];

  const [cpuResult, sensorsResult, smartResult] = await Promise.allSettled([
    si.cpuTemperature(),
    readHwmonSensors(),
    getSmart(),
  ]);

  const cpuTemp = cpuResult.status === "fulfilled" ? cpuResult.value : null;
  if (cpuResult.status === "rejected")
    errors.push("CPU temperature unavailable");

  const sensors =
    sensorsResult.status === "fulfilled" ? sensorsResult.value : [];
  const smart =
    smartResult.status === "fulfilled"
      ? smartResult.value
      : { available: false, message: "SMART check failed", disks: [] };

  return {
    status: errors.length === 0 ? "ok" : "partial",
    timestamp,
    cpu: {
      main: positive(cpuTemp?.main),
      max: positive(cpuTemp?.max),
      cores: (cpuTemp?.cores ?? []).filter((value) => positive(value) !== null),
    },
    sensors,
    smartAvailable: smart.available,
    smartMessage: smart.message,
    disks: smart.disks,
    errors: errors.length > 0 ? errors : undefined,
  };
}
