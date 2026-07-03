"use client";

import { useState } from "react";
import type { CreateRuleInput, RuleAction, RuleCondition } from "@/lib/types";

const OPERATORS = ["equals", "greaterThan", "contains"] as const;
const ACTION_TYPES = ["notify", "crmUpdate"] as const;

/** "1200" -> 1200, "true"/"false" -> boolean, otherwise left as a string — condition values are typed, but a plain text input isn't. */
function coerce(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw.trim() !== "" && !Number.isNaN(Number(raw))) return Number(raw);
  return raw;
}

interface ConditionDraft {
  field: string;
  operator: (typeof OPERATORS)[number];
  value: string;
}

interface ActionDraft {
  type: (typeof ACTION_TYPES)[number];
  url: string;
  message: string;
  endpoint: string;
  recordIdField: string;
}

function emptyCondition(): ConditionDraft {
  return { field: "", operator: "equals", value: "" };
}

function emptyAction(): ActionDraft {
  return { type: "notify", url: "", message: "", endpoint: "", recordIdField: "id" };
}

function toRuleAction(draft: ActionDraft): RuleAction {
  if (draft.type === "notify") {
    const config: Record<string, unknown> = { url: draft.url };
    if (draft.message) config.message = draft.message;
    return { type: "notify", config };
  }
  return { type: "crmUpdate", config: { endpoint: draft.endpoint, recordIdField: draft.recordIdField || "id" } };
}

interface RuleBuilderProps {
  onSubmit: (input: CreateRuleInput) => Promise<void>;
}

/**
 * Structured, type-aware form rather than a raw JSON textarea — condition
 * operators and action types are the exact fixed set the backend registries
 * support (rules/infrastructure/operators, actions/infrastructure/executors),
 * so a dropdown is both friendlier and can't submit something the engine
 * doesn't recognize.
 */
export function RuleBuilder({ onSubmit }: RuleBuilderProps) {
  const [name, setName] = useState("");
  const [source, setSource] = useState("generic");
  const [eventType, setEventType] = useState("");
  const [conditions, setConditions] = useState<ConditionDraft[]>([]);
  const [actions, setActions] = useState<ActionDraft[]>([emptyAction()]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateCondition(index: number, patch: Partial<ConditionDraft>) {
    setConditions((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  function updateAction(index: number, patch: Partial<ActionDraft>) {
    setActions((prev) => prev.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !eventType.trim() || actions.length === 0) {
      setError("Name, event type, and at least one action are required.");
      return;
    }

    const ruleConditions: RuleCondition[] = conditions
      .filter((c) => c.field.trim())
      .map((c) => ({ field: c.field.trim(), operator: c.operator, value: coerce(c.value) }));

    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        source: source.trim() || "generic",
        eventType: eventType.trim(),
        conditions: ruleConditions,
        actions: actions.map(toRuleAction),
      });
      setName("");
      setEventType("");
      setConditions([]);
      setActions([emptyAction()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create rule");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5 rounded-xl border border-border bg-surface-card p-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="High value order alert" className={inputClass} />
        </Field>
        <Field label="Source">
          <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="generic" className={inputClass} />
        </Field>
        <Field label="Event type">
          <input value={eventType} onChange={(e) => setEventType(e.target.value)} placeholder="order.created" className={inputClass} />
        </Field>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Conditions <span className="font-normal normal-case text-ink-muted">(all must match; none = always)</span>
          </h3>
          <button type="button" onClick={() => setConditions((p) => [...p, emptyCondition()])} className={addButtonClass}>
            + Condition
          </button>
        </div>
        <div className="flex flex-col gap-2">
          {conditions.map((condition, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                value={condition.field}
                onChange={(e) => updateCondition(index, { field: e.target.value })}
                placeholder="total"
                className={`${inputClass} flex-1`}
              />
              <select
                value={condition.operator}
                onChange={(e) => updateCondition(index, { operator: e.target.value as ConditionDraft["operator"] })}
                className={inputClass}
              >
                {OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
              <input
                value={condition.value}
                onChange={(e) => updateCondition(index, { value: e.target.value })}
                placeholder="500"
                className={`${inputClass} flex-1`}
              />
              <button
                type="button"
                onClick={() => setConditions((p) => p.filter((_, i) => i !== index))}
                className="text-ink-muted hover:text-status-critical"
                aria-label="Remove condition"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Actions</h3>
          <button type="button" onClick={() => setActions((p) => [...p, emptyAction()])} className={addButtonClass}>
            + Action
          </button>
        </div>
        <div className="flex flex-col gap-3">
          {actions.map((action, index) => (
            <div key={index} className="flex flex-col gap-2 rounded-lg border border-hairline p-3">
              <div className="flex items-center justify-between">
                <select
                  value={action.type}
                  onChange={(e) => updateAction(index, { type: e.target.value as ActionDraft["type"] })}
                  className={inputClass}
                >
                  {ACTION_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                {actions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setActions((p) => p.filter((_, i) => i !== index))}
                    className="text-ink-muted hover:text-status-critical"
                    aria-label="Remove action"
                  >
                    ×
                  </button>
                )}
              </div>
              {action.type === "notify" ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={action.url}
                    onChange={(e) => updateAction(index, { url: e.target.value })}
                    placeholder="https://hooks.slack.com/..."
                    className={inputClass}
                  />
                  <input
                    value={action.message}
                    onChange={(e) => updateAction(index, { message: e.target.value })}
                    placeholder="Message (optional)"
                    className={inputClass}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={action.endpoint}
                    onChange={(e) => updateAction(index, { endpoint: e.target.value })}
                    placeholder="https://crm.example.com/update"
                    className={inputClass}
                  />
                  <input
                    value={action.recordIdField}
                    onChange={(e) => updateAction(index, { recordIdField: e.target.value })}
                    placeholder="recordIdField (default: id)"
                    className={inputClass}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-status-critical">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="self-start rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? "Creating…" : "Create rule"}
      </button>
    </form>
  );
}

const inputClass =
  "rounded-md border border-border bg-surface-page px-2.5 py-1.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-accent focus:outline-none";
const addButtonClass = "text-xs font-medium text-accent hover:underline";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-ink-secondary">{label}</span>
      {children}
    </label>
  );
}
