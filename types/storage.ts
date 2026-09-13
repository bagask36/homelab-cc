import { z } from "zod";

export const filesystemSchema = z.object({
  fs: z.string(),
  type: z.string(),
  mount: z.string(),
  size: z.number(),
  used: z.number(),
  available: z.number(),
  usagePercent: z.number(),
});

export const storageSummarySchema = z.object({
  total: z.number(),
  used: z.number(),
  available: z.number(),
  usagePercent: z.number(),
});

export const storageResponseSchema = z.object({
  status: z.enum(["ok", "partial", "unavailable"]),
  timestamp: z.string(),
  summary: storageSummarySchema.optional(),
  primary: filesystemSchema.optional(),
  filesystems: z.array(filesystemSchema).optional(),
  errors: z.array(z.string()).optional(),
});

export type Filesystem = z.infer<typeof filesystemSchema>;
export type StorageSummary = z.infer<typeof storageSummarySchema>;
export type StorageResponse = z.infer<typeof storageResponseSchema>;

export const directoryEntrySchema = z.object({
  name: z.string(),
  path: z.string(),
  size: z.number(),
  isDir: z.boolean(),
  hasChildren: z.boolean().optional(),
  percentOfParent: z.number(),
  percentOfMount: z.number().optional(),
});

export const directoryBreakdownResponseSchema = z.object({
  status: z.enum(["ok", "unavailable"]),
  path: z.string(),
  mount: z.string(),
  totalScannedSize: z.number(),
  items: z.array(directoryEntrySchema),
  errors: z.array(z.string()).optional(),
});

export const volumeAdjustmentPlanSchema = z.object({
  status: z.enum(["ok", "unavailable"]),
  isLvm: z.boolean(),
  volumeGroup: z.string().optional(),
  sourceVolume: z
    .object({
      name: z.string(),
      mount: z.string(),
      fs: z.string(),
      type: z.string(),
      size: z.number(),
      used: z.number(),
      available: z.number(),
    })
    .optional(),
  targetVolume: z
    .object({
      name: z.string(),
      mount: z.string(),
      fs: z.string(),
      type: z.string(),
      size: z.number(),
      used: z.number(),
      available: z.number(),
    })
    .optional(),
  generatedCommands: z.array(z.string()).optional(),
  script: z.string().optional(),
  safetyNotes: z.array(z.string()).optional(),
  dockerDataOption: z
    .object({
      suggested: z.boolean(),
      description: z.string(),
      steps: z.array(z.string()),
    })
    .optional(),
  errors: z.array(z.string()).optional(),
});

export type DirectoryEntry = z.infer<typeof directoryEntrySchema>;
export type DirectoryBreakdownResponse = z.infer<
  typeof directoryBreakdownResponseSchema
>;
export type VolumeAdjustmentPlan = z.infer<typeof volumeAdjustmentPlanSchema>;

