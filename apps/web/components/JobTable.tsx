"use client";

import Link from "next/link";
import { StatusPill } from "./StatusPill";
import type { JobExecutionSummary } from "@/lib/types";
import { REPLAYABLE_JOB_STATUSES } from "@/lib/api";

interface JobTableProps {
  jobs: JobExecutionSummary[];
  onReplay?: (jobId: string) => void;
  replayingId?: string | null;
}

/**
 * Presentational only — the replay click is handed back to the caller via
 * onReplay so this component never talks to the API directly. Replay is
 * only ever shown for failed/dead_letter rows, per the brief.
 */
export function JobTable({ jobs, onReplay, replayingId }: JobTableProps) {
  if (jobs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface-card px-6 py-12 text-center text-sm text-ink-muted">
        No jobs yet — ingest a webhook that matches an active rule to see one here.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface-card">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-hairline text-left text-xs uppercase tracking-wide text-ink-muted">
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Correlation ID</th>
            <th className="px-4 py-3 font-medium">Actions</th>
            <th className="px-4 py-3 font-medium">Created</th>
            <th className="px-4 py-3 font-medium" />
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => {
            const canReplay = REPLAYABLE_JOB_STATUSES.includes(job.status);
            const isReplaying = replayingId === job.id;
            return (
              <tr key={job.id} className="border-b border-hairline last:border-0 hover:bg-surface-page/60">
                <td className="px-4 py-3">
                  <StatusPill status={job.status} />
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={`/jobs/${job.id}`}
                    className="font-mono text-xs text-ink-secondary hover:text-accent hover:underline"
                    title={job.correlationId}
                  >
                    {job.correlationId.slice(0, 8)}…
                  </Link>
                </td>
                <td className="px-4 py-3 tabular-nums text-ink-secondary">{job.actionCount}</td>
                <td className="px-4 py-3 text-ink-secondary">{new Date(job.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3 text-right">
                  {canReplay && onReplay && (
                    <button
                      type="button"
                      onClick={() => onReplay(job.id)}
                      disabled={isReplaying}
                      className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-ink-primary transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isReplaying ? "Replaying…" : "Replay"}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
