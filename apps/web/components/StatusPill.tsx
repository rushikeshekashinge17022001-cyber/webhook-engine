import type { ActionAttemptStatus, JobExecutionStatus } from "@/lib/types";

type Status = JobExecutionStatus | ActionAttemptStatus;

type Tone = "neutral" | "accent" | "good" | "serious" | "critical";

const STATUS_CONFIG: Record<Status, { label: string; tone: Tone }> = {
  pending: { label: "Pending", tone: "neutral" },
  running: { label: "Running", tone: "accent" },
  completed: { label: "Completed", tone: "good" },
  succeeded: { label: "Succeeded", tone: "good" },
  failed: { label: "Failed", tone: "serious" },
  dead_letter: { label: "Dead letter", tone: "critical" },
};

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-hairline/40 text-ink-secondary",
  accent: "bg-accent/12 text-accent",
  good: "bg-status-good-bg text-status-good",
  serious: "bg-status-serious-bg text-status-serious",
  critical: "bg-status-critical-bg text-status-critical",
};

function StatusIcon({ tone }: { tone: Tone }) {
  const common = "h-3 w-3 shrink-0";
  switch (tone) {
    case "good":
      return (
        <svg viewBox="0 0 16 16" fill="none" className={common} aria-hidden="true">
          <path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "serious":
      return (
        <svg viewBox="0 0 16 16" fill="none" className={common} aria-hidden="true">
          <path d="M8 5.5v3.25M8 11h.007" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          <path d="M6.9 2.7a1.3 1.3 0 0 1 2.2 0l5.15 8.9A1.3 1.3 0 0 1 13.15 13.5H2.85A1.3 1.3 0 0 1 1.75 11.6z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
    case "critical":
      return (
        <svg viewBox="0 0 16 16" fill="none" className={common} aria-hidden="true">
          <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.6" />
          <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "accent":
      return (
        <svg viewBox="0 0 16 16" fill="none" className={`${common} animate-pulse`} aria-hidden="true">
          <circle cx="8" cy="8" r="3.5" fill="currentColor" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 16 16" fill="none" className={common} aria-hidden="true">
          <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 5v3.2l2 1.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

/** Status is always paired with an icon + text label — never color alone. */
export function StatusPill({ status }: { status: Status }) {
  const config = STATUS_CONFIG[status] ?? { label: status, tone: "neutral" as Tone };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${TONE_CLASSES[config.tone]}`}
    >
      <StatusIcon tone={config.tone} />
      {config.label}
    </span>
  );
}
