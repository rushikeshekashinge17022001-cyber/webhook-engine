"use client";

import { useState } from "react";
import { RuleBuilder } from "@/components/RuleBuilder";
import { useRules } from "@/lib/hooks";
import { useTenant } from "@/lib/tenant-context";
import * as api from "@/lib/api";
import type { CreateRuleInput } from "@/lib/types";

export default function RulesPage() {
  const { currentTenantId, tenants, loading: tenantsLoading } = useTenant();
  const { data: rules, loading, error, refresh } = useRules(currentTenantId);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  async function handleCreate(input: CreateRuleInput) {
    if (!currentTenantId) throw new Error("Select a tenant first");
    await api.createRule(currentTenantId, input);
    refresh();
  }

  async function toggleActive(ruleId: string, active: boolean) {
    if (!currentTenantId) return;
    setTogglingId(ruleId);
    try {
      await api.updateRule(currentTenantId, ruleId, { active });
      refresh();
    } finally {
      setTogglingId(null);
    }
  }

  if (!tenantsLoading && tenants.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center gap-2 px-6 py-8 text-center">
        <h1 className="text-xl font-semibold text-ink-primary">No tenant yet</h1>
        <p className="max-w-sm text-sm text-ink-secondary">
          Create a tenant with the button in the header before defining rules.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink-primary">Rules</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          When an event from a source matches these conditions, run these actions.
        </p>
      </div>

      <RuleBuilder onSubmit={handleCreate} />

      {error && (
        <div className="rounded-lg border border-status-critical/30 bg-status-critical-bg px-4 py-2.5 text-sm text-status-critical">
          Failed to load rules: {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-border bg-surface-card px-6 py-12 text-center text-sm text-ink-muted">
          Loading…
        </div>
      ) : rules && rules.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {rules.map((rule) => (
            <li key={rule.id} className="rounded-xl border border-border bg-surface-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-ink-primary">{rule.name}</p>
                  <p className="text-xs text-ink-muted">
                    {rule.source} · {rule.eventType} · v{rule.version}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleActive(rule.id, !rule.active)}
                  disabled={togglingId === rule.id}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                    rule.active ? "bg-status-good-bg text-status-good" : "bg-hairline/40 text-ink-muted"
                  }`}
                >
                  {rule.active ? "Active" : "Inactive"}
                </button>
              </div>

              {rule.conditions.length > 0 && (
                <p className="mt-2 font-mono text-xs text-ink-secondary">
                  {rule.conditions.map((c) => `${c.field} ${c.operator} ${JSON.stringify(c.value)}`).join("  &&  ")}
                </p>
              )}

              <div className="mt-2 flex flex-wrap gap-1.5">
                {rule.actions.map((action, i) => (
                  <span key={i} className="rounded-md bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent">
                    {action.type}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-surface-card px-6 py-12 text-center text-sm text-ink-muted">
          No rules yet — create one above.
        </div>
      )}
    </div>
  );
}
