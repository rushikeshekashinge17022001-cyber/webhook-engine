"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Tenant } from "./types";
import { listTenants } from "./api";

interface TenantContextValue {
  tenants: Tenant[];
  currentTenantId: string | null;
  currentTenant: Tenant | null;
  setCurrentTenantId: (id: string) => void;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

const STORAGE_KEY = "webhook-engine.currentTenantId";

/**
 * Stands in for real auth per the brief ("a login-as-user-X stub is fine"):
 * every API call is scoped by an X-Tenant-Id header, so the whole app needs
 * to know which tenant is "logged in". This context is the single source
 * of truth for that — persisted to localStorage so a refresh doesn't lose
 * the selection.
 */
export function TenantProvider({ children }: { children: ReactNode }) {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [currentTenantId, setCurrentTenantIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const list = await listTenants();
      setTenants(list);
      setCurrentTenantIdState((prev) => {
        if (prev && list.some((t) => t._id === prev)) return prev;
        const stored = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
        if (stored && list.some((t) => t._id === stored)) return stored;
        return list[0]?._id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tenants");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // queueMicrotask: react-hooks' set-state-in-effect rule flags any
    // setState reachable synchronously from an effect body, including
    // through a called function like refresh() — deferring the call by a
    // microtask satisfies it without changing perceived timing (see the
    // identical pattern in lib/hooks.ts's useAsync).
    queueMicrotask(() => {
      void refresh();
    });
  }, []);

  function setCurrentTenantId(id: string) {
    setCurrentTenantIdState(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, id);
    }
  }

  const currentTenant = tenants.find((t) => t._id === currentTenantId) ?? null;

  return (
    <TenantContext.Provider
      value={{ tenants, currentTenantId, currentTenant, setCurrentTenantId, loading, error, refresh }}
    >
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error("useTenant must be used within a TenantProvider");
  }
  return ctx;
}
