interface StatCardProps {
  label: string;
  value: number | string;
  tone?: "neutral" | "accent" | "good" | "serious" | "critical";
  hint?: string;
}

const TONE_TEXT: Record<NonNullable<StatCardProps["tone"]>, string> = {
  neutral: "text-ink-primary",
  accent: "text-accent",
  good: "text-status-good",
  serious: "text-status-serious",
  critical: "text-status-critical",
};

/**
 * The stat-tile figure contract without a sparkline/delta — there's no
 * historical aggregation endpoint yet to drive one honestly. `hint` and
 * `tone` are enough surface area to add a trend indicator later without
 * changing every call site.
 */
export function StatCard({ label, value, tone = "neutral", hint }: StatCardProps) {
  return (
    <div className="rounded-xl border border-border bg-surface-card px-5 py-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</p>
      <p className={`mt-2 text-3xl font-semibold tabular-nums ${TONE_TEXT[tone]}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-secondary">{hint}</p>}
    </div>
  );
}
