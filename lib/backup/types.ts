import { z } from "zod";

export type {
  BackupHistory,
  BackupJob,
  BackupStatus,
  BackupType,
  DatabaseType,
} from "@/lib/generated/prisma/client";

import type {
  BackupHistory as PrismaBackupHistory,
  BackupJob as PrismaBackupJob,
} from "@/lib/generated/prisma/client";

export type BackupJobWithHistory = PrismaBackupJob & {
  histories: PrismaBackupHistory[];
  lastHistory?: PrismaBackupHistory | null;
};

export const createBackupJobSchema = z.object({
  name: z.string().min(1, "Name is required"),
  containerId: z.string().optional().nullable(),
  containerName: z.string().min(1, "Container name is required"),
  backupType: z.enum(["DATABASE", "FILES", "FULL"]).default("FULL"),
  databaseType: z
    .enum(["POSTGRES", "MYSQL", "MONGODB", "SQLITE", "NONE"])
    .default("NONE"),
  dbContainerId: z.string().optional().nullable(),
  dbContainerName: z.string().optional().nullable(),
  dbUser: z.string().optional().nullable(),
  dbName: z.string().optional().nullable(),
  dbPassword: z.string().optional().nullable(),
  filePath: z.string().optional().nullable(),
  cronSchedule: z.string().default("0 2 * * *"),
  retentionDays: z.number().int().min(1).max(365).default(7),
  enabled: z.boolean().default(true),
});

export const updateBackupJobSchema = createBackupJobSchema.partial();

export type CreateBackupJobInput = z.infer<typeof createBackupJobSchema>;
export type UpdateBackupJobInput = z.infer<typeof updateBackupJobSchema>;

export type BackupExecutionResult = {
  success: boolean;
  historyId?: string;
  fileName?: string;
  filePath?: string;
  fileSizeBytes?: number;
  durationMs?: number;
  errorMessage?: string;
};
