import { z } from "zod";

export const smartHealthSchema = z.enum(["passed", "failed", "unknown"]);

export const diskHealthSchema = z.object({
  device: z.string(),
  model: z.string(),
  serial: z.string().nullable(),
  protocol: z.enum(["nvme", "ata", "scsi", "unknown"]),
  sizeBytes: z.number().nullable(),
  smart: smartHealthSchema,
  temperature: z.number().nullable(),
  powerOnHours: z.number().nullable(),
  /** ATA: reallocated + pending + offline-uncorrectable sectors. */
  badSectors: z.number().nullable(),
  /** NVMe: endurance used, 0–100+. */
  percentageUsed: z.number().nullable(),
  mediaErrors: z.number().nullable(),
  standby: z.boolean(),
  message: z.string().nullable(),
});

export const temperatureSensorSchema = z.object({
  name: z.string(),
  label: z.string(),
  temperature: z.number(),
});

export const hardwareResponseSchema = z.object({
  status: z.enum(["ok", "partial", "unavailable"]),
  timestamp: z.string(),
  cpu: z.object({
    main: z.number().nullable(),
    max: z.number().nullable(),
    cores: z.array(z.number()),
  }),
  sensors: z.array(temperatureSensorSchema),
  smartAvailable: z.boolean(),
  smartMessage: z.string().nullable(),
  disks: z.array(diskHealthSchema),
  errors: z.array(z.string()).optional(),
});

export type SmartHealth = z.infer<typeof smartHealthSchema>;
export type DiskHealth = z.infer<typeof diskHealthSchema>;
export type TemperatureSensor = z.infer<typeof temperatureSensorSchema>;
export type HardwareResponse = z.infer<typeof hardwareResponseSchema>;
