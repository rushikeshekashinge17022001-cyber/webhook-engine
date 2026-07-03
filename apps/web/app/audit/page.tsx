"use client";

import { useAuditLog } from "@/lib/hooks";
import { useTenant } from "@/lib/tenant-context";

export default function AuditLogPage() {
  const { currentTenantId, tenants, loading: tenantsLoading } = useTenant();
  const { data: entries, loading, error } = useAuditLog(currentTenantId);

  if (!tenantsLoading && tenants.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-2 px-6 py-8 text-center">
        <h1 className="text-xl font-semibold text-ink-primary">No tenant yet</h1>
        <p className="max-w-sm text-sm text-ink-secondary">
          Create a tenant with the button in the header to start generating audit history.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink-primary">Audit Log</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Every mutating action for this tenant — tenant creation, rule changes, replay triggers.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-status-critical/30 bg-status-critical-bg px-4 py-2.5 text-sm text-status-critical">
          Failed to load audit log: {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-border bg-surface-card px-6 py-12 text-center text-sm text-ink-muted">
          Loading…
        </div>
      ) : entries && entries.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-hairline text-left text-xs uppercase tracking-wide text-ink-muted">
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Entity</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Correlation ID</th>
                <th className="px-4 py-3 font-medium">When</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry._id} className="border-b border-hairline last:border-0 hover:bg-surface-page/60">
                  <td className="px-4 py-3">
                    <span className="rounded-md bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent">
                      {entry.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink-secondary">
                    <span className="font-medium text-ink-primary">{entry.entityType}</span>{" "}
                    <span className="font-mono text-xs">{entry.entityId.slice(0, 8)}…</span>
                  </td>
                  <td className="px-4 py-3 text-ink-secondary">{entry.actor ?? "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs text-ink-secondary" title={entry.correlationId}>
                    {entry.correlationId ? `${entry.correlationId.slice(0, 8)}…` : "—"}
                  </td>
                  <td className="px-4 py-3 text-ink-secondary">{new Date(entry.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-surface-card px-6 py-12 text-center text-sm text-ink-muted">
          No audit entries yet — create a rule or replay a job to see one here.
        </div>
      )}
    </div>
  );
}
