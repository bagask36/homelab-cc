import { NextResponse } from "next/server";

import {
  getAlertRules,
  invalidateAlertRulesCache,
  THRESHOLD_ALERT_TYPES,
} from "@/lib/alerts/rules";
import { writeAuditLog } from "@/lib/audit/logger";
import { isSessionUser, requireApiSession } from "@/lib/auth/require-session";
import { getPrisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/notifications/channels";
import { alertTypeSchema } from "@/types/alert";
import { updateAlertRulesSchema } from "@/types/notification";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const rules = await getAlertRules({ fresh: true });
  return NextResponse.json({
    status: "ok",
    rules: alertTypeSchema.options.map((type) => rules[type]),
  });
}

export async function PUT(request: Request) {
  const session = await requireApiSession();
  if (!isSessionUser(session)) return session;

  const prisma = getPrisma();
  if (!prisma) return jsonError("Database not configured", 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body", 400);
  }

  const parsed = updateAlertRulesSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues.map((issue) => issue.message),
      400
    );
  }

  try {
    const current = await getAlertRules({ fresh: true });

    for (const update of parsed.data.rules) {
      const merged = { ...current[update.type], ...update };
      const hasThresholds = THRESHOLD_ALERT_TYPES.includes(update.type);

      if (
        hasThresholds &&
        merged.warningThreshold != null &&
        merged.criticalThreshold != null &&
        merged.warningThreshold > merged.criticalThreshold
      ) {
        return jsonError(
          `${update.type}: warning threshold must not exceed critical threshold`,
          400
        );
      }

      const data = {
        enabled: merged.enabled,
        warningThreshold: hasThresholds ? merged.warningThreshold : null,
        criticalThreshold: hasThresholds ? merged.criticalThreshold : null,
        forSeconds: merged.forSeconds,
        mutedUntil: merged.mutedUntil ? new Date(merged.mutedUntil) : null,
      };

      await prisma.alertRule.upsert({
        where: { type: update.type },
        create: { type: update.type, ...data },
        update: data,
      });
    }

    invalidateAlertRulesCache();

    await writeAuditLog({
      user: session,
      action: "alert.rules.update",
      target: "alert-rules",
      targetName: parsed.data.rules.map((rule) => rule.type).join(", "),
      success: true,
      message: `Updated alert rules: ${parsed.data.rules
        .map((rule) => rule.type)
        .join(", ")}`,
    });

    const rules = await getAlertRules({ fresh: true });
    return NextResponse.json({
      status: "ok",
      rules: alertTypeSchema.options.map((type) => rules[type]),
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to update alert rules",
      500
    );
  }
}
