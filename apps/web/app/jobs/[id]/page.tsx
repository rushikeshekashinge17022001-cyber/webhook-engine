"use client";

import { use, useState } from "react";
import Link from "next/link";
import { StatusPill } from "@/components/StatusPill";
import { useJob, useJobReplays } from "@/lib/hooks";
import { useTenant } from "@/lib/tenant-context";
import { REPLAYABLE_JOB_STATUSES } from "@/lib/api";
import * as api from "@/lib/api";

export default function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { currentTenantId } = useTenant();
  const { data: job, loading, error, refresh } = useJob(currentTenantId, id);
  const { data: replays, refresh: refreshReplays } = useJobReplays(currentTenantId, id);
  const [replaying, setReplaying] = useState(false);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleReplay() {
    if (!currentTenantId || !job) return;
    setReplaying(true);
    setReplayError(null);
    try {
      await api.replayJob(currentTenantId, job.id, "job-detail-operator");
      refresh();
      refreshReplays();
    } catch (err) {
      setReplayError(err instanceof Error ? err.message : "Replay failed");
    } finally {
      setReplaying(false);
    }
  }

  async function copyCorrelationId() {
    if (!job) return;
    await navigator.clipboard.writeText(job.correlationId).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-8">
      <Link href="/" className="text-sm text-ink-secondary hover:text-accent">
        ← Back to jobs
      </Link>

      {loading && (
        <div className="rounded-xl border border-border bg-surface-card px-6 py-12 text-center text-sm text-ink-muted">
          Loading…
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-status-critical/30 bg-status-critical-bg px-4 py-2.5 text-sm text-status-critical">
          Failed to load job: {error}
        </div>
      )}

      {job && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-border bg-surface-card px-6 py-5">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <StatusPill status={job.status} />
                <span className="text-xs text-ink-muted">
                  Created {new Date(job.createdAt).toLocaleString()}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wide text-ink-muted">Correlation ID</span>
                <button
                  type="button"
                  onClick={copyCorrelationId}
                  className="rounded-md border border-border px-2 py-0.5 font-mono text-xs text-ink-primary hover:border-accent hover:text-accent"
                  title="Click to copy — trace this event end-to-end across logs"
                >
                  {job.correlationId} {copied ? "✓" : ""}
                </button>
              </div>
            </div>

            {REPLAYABLE_JOB_STATUSES.includes(job.status) && (
              <button
                type="button"
                onClick={handleReplay}
                disabled={replaying}
                className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {replaying ? "Replaying…" : "Replay failed actions"}
              </button>
            )}
          </div>

          {replayError && (
            <div className="rounded-lg border border-status-critical/30 bg-status-critical-bg px-4 py-2.5 text-sm text-status-critical">
              {replayError}
            </div>
          )}

          <section>
            <h2 className="mb-3 text-sm font-semibold text-ink-primary">Actions</h2>
            <div className="overflow-hidden rounded-xl border border-border bg-surface-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-hairline text-left text-xs uppercase tracking-wide text-ink-muted">
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Attempt</th>
                    <th className="px-4 py-3 font-medium">Error</th>
                  </tr>
                </thead>
                <tbody>
                  {job.actions.map((action) => (
                    <tr key={action.id} className="border-b border-hairline last:border-0">
                      <td className="px-4 py-3 font-medium text-ink-primary">{action.actionType}</td>
                      <td className="px-4 py-3">
                        <StatusPill status={action.status} />
                      </td>
                      <td className="px-4 py-3 tabular-nums text-ink-secondary">{action.attemptNumber}</td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {action.error ? <span className="font-mono text-xs">{action.error}</span> : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {replays && replays.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold text-ink-primary">Replay history</h2>
              <ul className="flex flex-col gap-2">
                {replays.map((replay) => (
                  <li
                    key={replay.id}
                    className="flex items-center justify-between rounded-lg border border-border bg-surface-card px-4 py-2.5 text-sm text-ink-secondary"
                  >
                    <span>
                      Triggered by <span className="font-medium text-ink-primary">{replay.triggeredBy}</span>
                    </span>
                    <span className="text-xs text-ink-muted">{new Date(replay.triggeredAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
