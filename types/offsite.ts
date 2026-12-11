import { z } from "zod";

export const offsiteTargetTypeSchema = z.enum(["S3", "LOCAL"]);
export type OffsiteTargetType = z.infer<typeof offsiteTargetTypeSchema>;

export const s3ConfigSchema = z.object({
  /** Empty for AWS; set for Backblaze B2, Cloudflare R2, MinIO, Wasabi, … */
  endpoint: z
    .string()
    .trim()
    .url("Endpoint must be a valid URL")
    .optional(),
  region: z.string().trim().min(1).default("us-east-1"),
  bucket: z.string().trim().min(1, "Bucket is required"),
  prefix: z
    .string()
    .trim()
    .default("homelab-cc")
    .transform((value) => value.replace(/^\/+|\/+$/g, "")),
  accessKeyId: z.string().trim().min(1, "Access key ID is required"),
  secretAccessKey: z.string().trim().min(1, "Secret access key is required"),
  forcePathStyle: z.boolean().default(true),
});

export const localConfigSchema = z.object({
  path: z
    .string()
    .trim()
    .min(1, "Path is required")
    .refine((value) => value.startsWith("/"), "Path must be absolute"),
});

export const offsiteConfigSchemas = {
  S3: s3ConfigSchema,
  LOCAL: localConfigSchema,
} as const;

/** Config keys never sent back to the browser. */
export const offsiteSecretKeys = ["secretAccessKey"] as const;

export type S3Config = z.infer<typeof s3ConfigSchema>;
export type LocalConfig = z.infer<typeof localConfigSchema>;

export const createOffsiteTargetSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  type: offsiteTargetTypeSchema,
  config: z.record(z.string(), z.unknown()),
  enabled: z.boolean().default(true),
  retentionDays: z.number().int().min(1).max(3650).nullable().default(null),
});

export const updateOffsiteTargetSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  enabled: z.boolean().optional(),
  retentionDays: z.number().int().min(1).max(3650).nullable().optional(),
});

export type OffsiteTargetView = {
  id: string;
  name: string;
  type: OffsiteTargetType;
  /** Human readable destination, e.g. "s3://bucket/prefix". */
  destination: string;
  /** Config without secrets, for the edit form. */
  config: Record<string, unknown>;
  hasSecret: boolean;
  enabled: boolean;
  retentionDays: number | null;
  lastError: string | null;
  stats: { stored: number; failed: number; bytes: number };
  createdAt: string;
};

export type BackupUploadView = {
  id: string;
  targetId: string;
  targetName: string;
  status: "PENDING" | "UPLOADING" | "SUCCESS" | "FAILED";
  error: string | null;
  completedAt: string | null;
};

export const restoreRequestSchema = z.object({
  restoreDatabase: z.boolean().default(true),
  restoreFiles: z.boolean().default(true),
  /** Run the job once before restoring, so the current state can be rolled back. */
  safetyBackup: z.boolean().default(true),
  /** Stop the app container while its files are replaced. */
  stopContainer: z.boolean().default(true),
});

export type RestoreRequest = z.infer<typeof restoreRequestSchema>;

export type RestoreStatus = "running" | "success" | "failed";

export type RestoreRunView = {
  id: string;
  historyId: string;
  jobName: string;
  fileName: string;
  status: RestoreStatus;
  step: string;
  log: string[];
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
};
