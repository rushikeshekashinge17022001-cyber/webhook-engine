import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Single AsyncLocalStorage store shared by tenant scoping and correlation-id
 * propagation. One store per in-flight request/job so both concerns stay in
 * sync without threading parameters through every function call.
 */
export interface RequestContextStore {
  tenantId: string;
  correlationId: string;
}

export const requestContextStorage =
  new AsyncLocalStorage<RequestContextStore>();

export function runWithRequestContext<T>(
  store: RequestContextStore,
  fn: () => T,
): T {
  return requestContextStorage.run(store, fn);
}

export function getRequestContext(): RequestContextStore | undefined {
  return requestContextStorage.getStore();
}

/**
 * Throws rather than returning undefined: any code path that needs the
 * tenant id but runs outside a request/job context is a bug, not a
 * legitimate "no tenant" state (see tenant-scope.plugin.ts, which relies on
 * this to fail closed instead of silently returning cross-tenant data).
 */
export function getCurrentTenantId(): string {
  const store = requestContextStorage.getStore();
  if (!store?.tenantId) {
    throw new Error(
      'No tenant context available. Code that touches tenant-scoped data must run inside runWithRequestContext().',
    );
  }
  return store.tenantId;
}
