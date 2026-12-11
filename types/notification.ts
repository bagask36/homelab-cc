import { z } from "zod";

import { alertSeveritySchema, alertTypeSchema } from "@/types/alert";

export const notificationChannelTypeSchema = z.enum([
  "TELEGRAM",
  "DISCORD",
  "NTFY",
  "WEBHOOK",
]);

export const telegramConfigSchema = z.object({
  botToken: z.string().trim().min(10, "Bot token is required"),
  chatId: z.string().trim().min(1, "Chat ID is required"),
});

export const discordConfigSchema = z.object({
  webhookUrl: z
    .string()
    .trim()
    .url("Webhook URL must be a valid URL")
    .refine((value) => value.startsWith("https://"), "Webhook URL must use https"),
});

export const ntfyConfigSchema = z.object({
  serverUrl: z.string().trim().url().default("https://ntfy.sh"),
  topic: z
    .string()
    .trim()
    .min(1, "Topic is required")
    .regex(/^[A-Za-z0-9_-]+$/, "Topic may only contain letters, digits, - and _"),
  token: z.string().trim().optional(),
});

export const webhookConfigSchema = z.object({
  url: z.string().trim().url("Webhook URL must be a valid URL"),
  secret: z.string().trim().optional(),
});

export const channelConfigSchemas = {
  TELEGRAM: telegramConfigSchema,
  DISCORD: discordConfigSchema,
  NTFY: ntfyConfigSchema,
  WEBHOOK: webhookConfigSchema,
} as const;

export const createNotificationChannelSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  type: notificationChannelTypeSchema,
  config: z.record(z.string(), z.unknown()),
  minSeverity: alertSeveritySchema.default("warning"),
  sendResolved: z.boolean().default(true),
  enabled: z.boolean().default(true),
});

export const updateNotificationChannelSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  minSeverity: alertSeveritySchema.optional(),
  sendResolved: z.boolean().optional(),
  enabled: z.boolean().optional(),
});

/** Channel as returned to the browser: secrets are masked. */
export type NotificationChannelView = {
  id: string;
  name: string;
  type: z.infer<typeof notificationChannelTypeSchema>;
  target: string;
  minSeverity: z.infer<typeof alertSeveritySchema>;
  sendResolved: boolean;
  enabled: boolean;
  lastSentAt: string | null;
  lastError: string | null;
  createdAt: string;
};

export const alertRuleSchema = z.object({
  type: alertTypeSchema,
  enabled: z.boolean(),
  warningThreshold: z.number().min(1).max(100).nullable(),
  criticalThreshold: z.number().min(1).max(100).nullable(),
  forSeconds: z.number().int().min(0).max(86_400),
  mutedUntil: z.string().nullable(),
});

export const updateAlertRulesSchema = z.object({
  rules: z
    .array(
      alertRuleSchema
        .partial()
        .required({ type: true })
        .refine(
          (rule) =>
            rule.warningThreshold == null ||
            rule.criticalThreshold == null ||
            rule.warningThreshold <= rule.criticalThreshold,
          "Warning threshold must be lower than or equal to critical threshold"
        )
    )
    .min(1),
});

export type NotificationChannelType = z.infer<typeof notificationChannelTypeSchema>;
export type AlertRuleView = z.infer<typeof alertRuleSchema>;

export type AlertEventView = {
  id: string;
  alertKey: string;
  type: string;
  severity: string;
  title: string;
  message: string;
  source: string | null;
  startedAt: string;
  resolvedAt: string | null;
  notifiedAt: string | null;
};

export function channelTypeLabel(type: NotificationChannelType): string {
  switch (type) {
    case "TELEGRAM":
      return "Telegram";
    case "DISCORD":
      return "Discord";
    case "NTFY":
      return "ntfy";
    case "WEBHOOK":
      return "Webhook";
  }
}
