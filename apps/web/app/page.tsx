"use client";

import { useMemo, useState } from "react";
import { StatCard } from "@/components/StatCard";
import { JobTable } from "@/components/JobTable";
import { useJobs } from "@/lib/hooks";
import { useTenant } from "@/lib/tenant-context";
import * as api from "@/lib/api";

export default function DashboardPage() {
  const { currentTenantId, tenants, loading: tenantsLoading } = useTenant();
  const { data: jobs, loading, error, refresh } = useJobs(currentTenantId ?? null);
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [replayError, setReplayError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const list = jobs ?? [];
    return {
      total: list.length,
      inFlight: list.filter((j) => j.status === "pending" || j.status === "running").length,
      completed: list.filter((j) => j.status === "completed").length,
      needsAttention: list.filter((j) => j.status === "failed" || j.status === "dead_letter").length,
    };
  }, [jobs]);

  async function handleReplay(jobId: string) {
    if (!currentTenantId) return;
    setReplayingId(jobId);
    setReplayError(null);
    try {
      await api.replayJob(currentTenantId, jobId, "dashboard-operator");
      refresh();
    } catch (err) {
      setReplayError(err instanceof Error ? err.message : "Replay failed");
    } finally {
      setReplayingId(null);
    }
  }

  if (!tenantsLoading && tenants.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-2 px-6 py-8 text-center">
        <h1 className="text-xl font-semibold text-ink-primary">No tenant yet</h1>
        <p className="max-w-sm text-sm text-ink-secondary">
          Create a tenant with the button in the header to start ingesting webhooks and defining rules.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink-primary">Jobs</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Every rule match that has fired, its current status, and a trace back to the webhook that triggered it.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Total jobs" value={stats.total} />
        <StatCard label="In flight" value={stats.inFlight} tone="accent" />
        <StatCard label="Completed" value={stats.completed} tone="good" />
        <StatCard label="Needs attention" value={stats.needsAttention} tone={stats.needsAttention > 0 ? "critical" : "neutral"} />
      </div>

      {replayError && (
        <div className="rounded-lg border border-status-critical/30 bg-status-critical-bg px-4 py-2.5 text-sm text-status-critical">
          {replayError}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-status-critical/30 bg-status-critical-bg px-4 py-2.5 text-sm text-status-critical">
          Failed to load jobs: {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-border bg-surface-card px-6 py-12 text-center text-sm text-ink-muted">
          Loading…
        </div>
      ) : (
        <JobTable jobs={jobs ?? []} onReplay={handleReplay} replayingId={replayingId} />
      )}
    </div>
  );
}
