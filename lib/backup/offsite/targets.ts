import { describeOffsiteTarget } from "@/lib/backup/offsite/storage";
import {
  offsiteConfigSchemas,
  offsiteSecretKeys,
  type OffsiteTargetType,
  type OffsiteTargetView,
} from "@/types/offsite";

type TargetRow = {
  id: string;
  name: string;
  type: OffsiteTargetType;
  config: unknown;
  enabled: boolean;
  retentionDays: number | null;
  lastError: string | null;
  createdAt: Date;
};

export type TargetStats = OffsiteTargetView["stats"];

export function toTargetView(
  row: TargetRow,
  stats: TargetStats = { stored: 0, failed: 0, bytes: 0 }
): OffsiteTargetView {
  const config = { ...((row.config as Record<string, unknown>) ?? {}) };
  let hasSecret = false;
  for (const key of offsiteSecretKeys) {
    if (key in config) {
      hasSecret = true;
      delete config[key];
    }
  }

  return {
    id: row.id,
    name: row.name,
    type: row.type,
    destination: describeOffsiteTarget(row),
    config,
    hasSecret,
    enabled: row.enabled,
    retentionDays: row.retentionDays,
    lastError: row.lastError,
    stats,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Validates a target config. A blank secret keeps the stored one, so secrets
 * never travel back to the browser; other blank values are cleared.
 */
export function parseOffsiteConfig(
  type: OffsiteTargetType,
  incoming: Record<string, unknown>,
  existing?: unknown
):
  | { success: true; config: Record<string, unknown> }
  | { success: false; errors: string[] } {
  const previous =
    existing && typeof existing === "object"
      ? (existing as Record<string, unknown>)
      : {};
  const merged: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(incoming)) {
    const blank = typeof value === "string" && value.trim() === "";
    if (blank) {
      if ((offsiteSecretKeys as readonly string[]).includes(key) && key in previous) {
        merged[key] = previous[key];
      }
      continue;
    }
    merged[key] = value;
  }
  for (const key of offsiteSecretKeys) {
    if (!(key in merged) && key in previous) merged[key] = previous[key];
  }

  const parsed = offsiteConfigSchemas[type].safeParse(merged);
  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.issues.map((issue) =>
        issue.path.length > 0
          ? `${issue.path.join(".")}: ${issue.message}`
          : issue.message
      ),
    };
  }
  return { success: true, config: parsed.data as Record<string, unknown> };
}
