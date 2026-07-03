"use client";

import { useState } from "react";
import { useTenant } from "@/lib/tenant-context";
import { createTenant } from "@/lib/api";

/**
 * The brief's "login as tenant X" stub, made concrete: a dropdown backed by
 * GET /tenants (deliberately ungated — see tenants.controller.ts) plus an
 * inline create form, since there's no seed data and no auth flow to get
 * one otherwise.
 */
export function TenantSwitcher() {
  const { tenants, currentTenantId, setCurrentTenantId, loading, refresh } = useTenant();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setFormError(null);
    try {
      const slug = name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");
      const tenant = await createTenant({ name: name.trim(), slug: `${slug}-${Date.now().toString(36)}` });
      await refresh();
      setCurrentTenantId(tenant._id);
      setName("");
      setCreating(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create tenant");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="h-9 w-40 animate-pulse rounded-md bg-hairline/50" />;
  }

  return (
    <div className="flex items-center gap-2">
      {tenants.length > 0 && (
        <select
          value={currentTenantId ?? ""}
          onChange={(e) => setCurrentTenantId(e.target.value)}
          className="rounded-md border border-border bg-surface-card px-2.5 py-1.5 text-sm text-ink-primary"
        >
          {tenants.map((tenant) => (
            <option key={tenant._id} value={tenant._id}>
              {tenant.name}
            </option>
          ))}
        </select>
      )}

      {!creating ? (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="rounded-md border border-border px-2.5 py-1.5 text-sm text-ink-secondary hover:border-accent hover:text-accent"
        >
          {tenants.length === 0 ? "Create a tenant" : "+ New"}
        </button>
      ) : (
        <form onSubmit={handleCreate} className="flex items-center gap-2">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tenant name"
            className="w-36 rounded-md border border-border bg-surface-card px-2.5 py-1.5 text-sm text-ink-primary placeholder:text-ink-muted"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-accent px-2.5 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-50"
          >
            {busy ? "…" : "Add"}
          </button>
          <button
            type="button"
            onClick={() => setCreating(false)}
            className="text-sm text-ink-muted hover:text-ink-primary"
          >
            Cancel
          </button>
        </form>
      )}
      {formError && <span className="text-xs text-status-critical">{formError}</span>}
    </div>
  );
}
