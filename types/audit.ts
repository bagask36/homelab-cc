import { z } from "zod";

export const auditActionSchema = z.enum([
  "container.start",
  "container.stop",
  "container.restart",
  "container.logs",
  "tunnel.ingress.create",
  "tunnel.ingress.update",
  "tunnel.ingress.delete",
  "tunnel.config.apply",
  "tunnel.config.import",
  "ollama.apikey.create",
  "ollama.apikey.revoke",
  "backup.job.create",
  "backup.job.update",
  "backup.job.delete",
  "backup.job.run",
  "backup.history.delete",
  "backup.restore",
  "backup.offsite.upload",
  "offsite.target.create",
  "offsite.target.update",
  "offsite.target.delete",
  "offsite.target.test",
  "alert.rules.update",
  "notification.channel.create",
  "notification.channel.update",
  "notification.channel.delete",
  "notification.channel.test",
]);

export const auditLogSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  userId: z.string(),
  username: z.string(),
  action: auditActionSchema,
  target: z.string(),
  targetName: z.string().nullable().optional(),
  success: z.boolean(),
  message: z.string().nullable().optional(),
});

export const auditLogsResponseSchema = z.object({
  status: z.enum(["ok", "unavailable"]),
  logs: z.array(auditLogSchema),
  total: z.number().int().optional(),
  page: z.number().int().optional(),
  pageSize: z.number().int().optional(),
  errors: z.array(z.string()).optional(),
});

export type AuditAction = z.infer<typeof auditActionSchema>;
export type AuditLogEntry = z.infer<typeof auditLogSchema>;
export type AuditLogsResponse = z.infer<typeof auditLogsResponseSchema>;

export function auditActionLabel(action: AuditAction): string {
  switch (action) {
    case "container.start":
      return "Start container";
    case "container.stop":
      return "Stop container";
    case "container.restart":
      return "Restart container";
    case "container.logs":
      return "View logs";
    case "tunnel.ingress.create":
      return "Add tunnel ingress";
    case "tunnel.ingress.update":
      return "Update tunnel ingress";
    case "tunnel.ingress.delete":
      return "Delete tunnel ingress";
    case "tunnel.config.apply":
      return "Apply tunnel config";
    case "tunnel.config.import":
      return "Import tunnel config";
    case "ollama.apikey.create":
      return "Create Ollama API key";
    case "ollama.apikey.revoke":
      return "Revoke Ollama API key";
    case "backup.job.create":
      return "Create backup job";
    case "backup.job.update":
      return "Update backup job";
    case "backup.job.delete":
      return "Delete backup job";
    case "backup.job.run":
      return "Run backup job";
    case "backup.history.delete":
      return "Delete backup file";
    case "backup.restore":
      return "Restore backup";
    case "backup.offsite.upload":
      return "Upload backup offsite";
    case "offsite.target.create":
      return "Add offsite target";
    case "offsite.target.update":
      return "Update offsite target";
    case "offsite.target.delete":
      return "Delete offsite target";
    case "offsite.target.test":
      return "Test offsite target";
    case "alert.rules.update":
      return "Update alert rules";
    case "notification.channel.create":
      return "Add notification channel";
    case "notification.channel.update":
      return "Update notification channel";
    case "notification.channel.delete":
      return "Delete notification channel";
    case "notification.channel.test":
      return "Test notification channel";
  }
}

export const auditCategories = [
  { value: "container", label: "Containers" },
  { value: "tunnel", label: "Tunnel" },
  { value: "backup", label: "Backups" },
  { value: "offsite", label: "Offsite" },
  { value: "ollama", label: "Ollama" },
  { value: "alert", label: "Alerts" },
  { value: "notification", label: "Notifications" },
] as const;

export type AuditCategory = (typeof auditCategories)[number]["value"];

export function isAuditCategory(value: string | null): value is AuditCategory {
  return auditCategories.some((category) => category.value === value);
}
