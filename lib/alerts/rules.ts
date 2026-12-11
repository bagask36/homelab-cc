import { ALERT_THRESHOLDS } from "@/lib/alerts/thresholds";
import { getPrisma } from "@/lib/db/prisma";
import { alertTypeSchema, type AlertType } from "@/types/alert";
import type { AlertRuleView } from "@/types/notification";

/** Types whose rule carries numeric percent thresholds. */
export const THRESHOLD_ALERT_TYPES: AlertType[] = [
  "cpu",
  "memory",
  "storage",
  "temperature",
  "disk",
];

const CACHE_TTL_MS = 10_000;

let cache: { rules: Record<AlertType, AlertRuleView>; at: number } | null = null;

export function defaultAlertRule(type: AlertType): AlertRuleView {
  const thresholds =
    type === "cpu" ||
    type === "memory" ||
    type === "storage" ||
    type === "temperature" ||
    type === "disk"
      ? ALERT_THRESHOLDS[type]
      : null;

  return {
    type,
    enabled: true,
    warningThreshold: thresholds?.warning ?? null,
    criticalThreshold: thresholds?.critical ?? null,
    // CPU spikes are common, so require it to stay high a bit longer.
    forSeconds: type === "cpu" || type === "temperature" ? 300 : 60,
    mutedUntil: null,
  };
}

function defaultRules(): Record<AlertType, AlertRuleView> {
  return Object.fromEntries(
    alertTypeSchema.options.map((type) => [type, defaultAlertRule(type)])
  ) as Record<AlertType, AlertRuleView>;
}

export async function getAlertRules(
  options: { fresh?: boolean } = {}
): Promise<Record<AlertType, AlertRuleView>> {
  if (!options.fresh && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.rules;
  }

  const rules = defaultRules();
  const prisma = getPrisma();

  if (prisma) {
    try {
      const stored = await prisma.alertRule.findMany();
      for (const row of stored) {
        const parsedType = alertTypeSchema.safeParse(row.type);
        if (!parsedType.success) continue;
        const type = parsedType.data;
        const hasThresholds = THRESHOLD_ALERT_TYPES.includes(type);
        rules[type] = {
          type,
          enabled: row.enabled,
          warningThreshold: hasThresholds
            ? (row.warningThreshold ?? rules[type].warningThreshold)
            : null,
          criticalThreshold: hasThresholds
            ? (row.criticalThreshold ?? rules[type].criticalThreshold)
            : null,
          forSeconds: row.forSeconds,
          mutedUntil: row.mutedUntil?.toISOString() ?? null,
        };
      }
    } catch (error) {
      console.error(
        "[alert-rules] Failed to load rules, using defaults:",
        error instanceof Error ? error.message : error
      );
    }
  }

  cache = { rules, at: Date.now() };
  return rules;
}

export function invalidateAlertRulesCache(): void {
  cache = null;
}

export function isRuleMuted(rule: AlertRuleView, now = Date.now()): boolean {
  return rule.mutedUntil !== null && new Date(rule.mutedUntil).getTime() > now;
}
