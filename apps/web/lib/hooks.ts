"use client";

import { useCallback, useEffect, useState } from "react";
import * as api from "./api";
import type { AuditLogEntry, JobExecutionStatus, JobExecutionSummary, JobStatusDetail, JobReplay, Rule } from "./types";

interface AsyncResource<T> {
  data: T | undefined;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * Small shared shape for "fetch this, refetch on demand" — used by every
 * data-driven view instead of duplicating loading/error state per page.
 * No caching/dedup layer; swap for a real data-fetching library later
 * without touching the call sites, since they only see { data, loading,
 * error, refresh }.
 */
function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncResource<T> {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let cancelled = false;
    // Deferred a microtask: setting state synchronously inside an effect
    // body (before any await) causes an extra render pass react-hooks'
    // set-state-in-effect rule flags — queueMicrotask moves it just past
    // the effect's synchronous execution without changing the timing a
    // user would perceive.
    queueMicrotask(() => {
      if (!cancelled) {
        setLoading(true);
        setError(null);
      }
    });
    fn()
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Request failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  return { data, loading, error, refresh };
}

export function useJobs(tenantId: string | null, status?: JobExecutionStatus): AsyncResource<JobExecutionSummary[]> {
  return useAsync(() => (tenantId ? api.listJobs(tenantId, status) : Promise.resolve([])), [tenantId, status]);
}

export function useJob(tenantId: string | null, id: string): AsyncResource<JobStatusDetail> {
  return useAsync(() => {
    if (!tenantId) return Promise.reject(new Error("No tenant selected"));
    return api.getJob(tenantId, id);
  }, [tenantId, id]);
}

export function useJobReplays(tenantId: string | null, id: string): AsyncResource<JobReplay[]> {
  return useAsync(() => (tenantId ? api.listJobReplays(tenantId, id) : Promise.resolve([])), [tenantId, id]);
}

export function useRules(tenantId: string | null): AsyncResource<Rule[]> {
  return useAsync(() => (tenantId ? api.listRules(tenantId) : Promise.resolve([])), [tenantId]);
}

export function useAuditLog(tenantId: string | null): AsyncResource<AuditLogEntry[]> {
  return useAsync(() => (tenantId ? api.listAuditLog(tenantId) : Promise.resolve([])), [tenantId]);
}
