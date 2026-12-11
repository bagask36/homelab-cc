"use client";

import { useState } from "react";
import { BellOffIcon, LoaderCircleIcon, SaveIcon } from "lucide-react";

import { DashboardPanel } from "@/components/dashboard/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendJson, useAlertRules } from "@/hooks/useAlertSettings";
import { alertTypeLabel, type AlertType } from "@/types/alert";

function unitFor(type: AlertType) {
  return type === "temperature" || type === "disk" ? "°C" : "%";
}
import type { AlertRuleView } from "@/types/notification";

const selectClass =
  "h-8 rounded-lg border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const FOR_OPTIONS = [
  { label: "Immediately", value: 0 },
  { label: "1 min", value: 60 },
  { label: "2 min", value: 120 },
  { label: "5 min", value: 300 },
  { label: "10 min", value: 600 },
  { label: "15 min", value: 900 },
  { label: "30 min", value: 1800 },
];

const MUTE_OPTIONS = [
  { label: "1 hour", hours: 1 },
  { label: "8 hours", hours: 8 },
  { label: "24 hours", hours: 24 },
  { label: "7 days", hours: 24 * 7 },
];

function isMuted(rule: AlertRuleView) {
  return rule.mutedUntil !== null && new Date(rule.mutedUntil) > new Date();
}

export function AlertRulesPanel() {
  const { data, error, isLoading, mutate } = useAlertRules();
  // null = no local edits; show the saved rules.
  const [edits, setEdits] = useState<AlertRuleView[] | null>(null);
  const saved = data?.rules ?? [];
  const draft = edits ?? saved;
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  function update(type: string, patch: Partial<AlertRuleView>) {
    setEdits((rules) =>
      (rules ?? saved).map((rule) =>
        rule.type === type ? { ...rule, ...patch } : rule
      )
    );
    setMessage(null);
  }

  async function save(rules: AlertRuleView[]) {
    setSaving(true);
    setMessage(null);
    try {
      const result = (await sendJson("/api/alerts/rules", "PUT", {
        rules,
      })) as { rules: AlertRuleView[] };
      await mutate({ status: "ok", rules: result.rules }, { revalidate: false });
      setEdits((current) => {
        if (!current) return null;
        // Keep unsaved edits to other rules, drop the ones just saved.
        const merged = current.map(
          (rule) =>
            result.rules.find(
              (r) => r.type === rule.type && rules.some((s) => s.type === r.type)
            ) ?? rule
        );
        return JSON.stringify(merged) === JSON.stringify(result.rules)
          ? null
          : merged;
      });
      setMessage({ ok: true, text: "Alert rules saved" });
    } catch (err) {
      setMessage({
        ok: false,
        text: err instanceof Error ? err.message : "Failed to save",
      });
    } finally {
      setSaving(false);
    }
  }

  function setMute(rule: AlertRuleView, hours: number | null) {
    const mutedUntil =
      hours === null
        ? null
        : new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    void save([{ ...rule, mutedUntil }]);
  }

  const dirty = edits !== null && JSON.stringify(edits) !== JSON.stringify(saved);

  return (
    <DashboardPanel
      title="Alert rules"
      description="Thresholds, how long a problem must last before you are notified, and temporary mutes"
    >
      {error && !data ? (
        <p className="text-sm text-destructive">{error.message}</p>
      ) : isLoading && !data ? (
        <p className="text-sm text-muted-foreground">Loading rules…</p>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Check</th>
                  <th className="py-2 pr-3 font-medium">Enabled</th>
                  <th className="py-2 pr-3 font-medium">Warning ≥</th>
                  <th className="py-2 pr-3 font-medium">Critical ≥</th>
                  <th className="py-2 pr-3 font-medium">Notify after</th>
                  <th className="py-2 font-medium">Mute</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {draft.map((rule) => {
                  const hasThresholds = rule.warningThreshold !== null;
                  const muted = isMuted(rule);
                  return (
                    <tr key={rule.type} className="align-middle">
                      <td className="py-2.5 pr-3 font-medium">
                        <div className="flex items-center gap-2">
                          {alertTypeLabel(rule.type)}
                          {muted && (
                            <Badge variant="secondary" className="gap-1">
                              <BellOffIcon />
                              until{" "}
                              {new Date(rule.mutedUntil!).toLocaleString([], {
                                dateStyle: "short",
                                timeStyle: "short",
                              })}
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="checkbox"
                          aria-label={`Enable ${alertTypeLabel(rule.type)} alerts`}
                          className="size-4 accent-primary"
                          checked={rule.enabled}
                          onChange={(e) =>
                            update(rule.type, { enabled: e.target.checked })
                          }
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        {hasThresholds ? (
                          <ThresholdInput
                            unit={unitFor(rule.type)}
                            label={`${alertTypeLabel(rule.type)} warning threshold`}
                            value={rule.warningThreshold}
                            onChange={(value) =>
                              update(rule.type, { warningThreshold: value })
                            }
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            On failure
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {hasThresholds ? (
                          <ThresholdInput
                            unit={unitFor(rule.type)}
                            label={`${alertTypeLabel(rule.type)} critical threshold`}
                            value={rule.criticalThreshold}
                            onChange={(value) =>
                              update(rule.type, { criticalThreshold: value })
                            }
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <select
                          aria-label={`${alertTypeLabel(rule.type)} notify after`}
                          className={selectClass}
                          value={rule.forSeconds}
                          onChange={(e) =>
                            update(rule.type, {
                              forSeconds: Number(e.target.value),
                            })
                          }
                        >
                          {FOR_OPTIONS.some(
                            (option) => option.value === rule.forSeconds
                          ) ? null : (
                            <option value={rule.forSeconds}>
                              {rule.forSeconds}s
                            </option>
                          )}
                          {FOR_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5">
                        {muted ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={saving}
                            onClick={() => setMute(rule, null)}
                          >
                            Unmute
                          </Button>
                        ) : (
                          <select
                            aria-label={`Mute ${alertTypeLabel(rule.type)} notifications`}
                            className={selectClass}
                            value=""
                            disabled={saving}
                            onChange={(e) =>
                              setMute(rule, Number(e.target.value))
                            }
                          >
                            <option value="" disabled>
                              Mute for…
                            </option>
                            {MUTE_OPTIONS.map((option) => (
                              <option key={option.hours} value={option.hours}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {message && (
              <p
                className={
                  message.ok
                    ? "text-xs text-emerald-500"
                    : "text-xs text-destructive"
                }
              >
                {message.text}
              </p>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={!dirty || saving}
              onClick={() => setEdits(null)}
            >
              Reset
            </Button>
            <Button
              size="sm"
              disabled={!dirty || saving}
              onClick={() => void save(draft)}
            >
              {saving ? (
                <LoaderCircleIcon className="animate-spin" />
              ) : (
                <SaveIcon />
              )}
              Save rules
            </Button>
          </div>
        </div>
      )}
    </DashboardPanel>
  );
}

function ThresholdInput({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: number | null;
  onChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Input
        type="number"
        min={1}
        max={100}
        aria-label={label}
        className="h-8 w-20"
        value={value ?? ""}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="text-xs text-muted-foreground">{unit}</span>
    </div>
  );
}
