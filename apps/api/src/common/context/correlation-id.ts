import { randomUUID } from 'node:crypto';
import { getRequestContext, requestContextStorage } from './tenant-context';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

export function generateCorrelationId(): string {
  return randomUUID();
}

/**
 * Prefer a correlation id the caller already has (e.g. a source platform's
 * own delivery id, or a value a tenant is retrying with) so traces line up
 * across systems we don't control. Fall back to generating one at ingestion.
 */
export function resolveCorrelationId(headerValue: unknown): string {
  if (typeof headerValue === 'string' && headerValue.trim().length > 0) {
    return headerValue.trim();
  }
  return generateCorrelationId();
}

export function getCurrentCorrelationId(): string | undefined {
  return getRequestContext()?.correlationId;
}

/**
 * Overrides the correlation id on the *current* request's context object.
 * Since AsyncLocalStorage stores a reference, mutating a field on it is
 * visible to everyone still inside the same run() — including subsequent
 * log lines — without re-entering the store. Used at ingestion when a
 * source platform's own delivery id (e.g. Shopify's webhook id) turns out
 * to be a better trace key than the id CorrelationIdInterceptor generated
 * before the request body/adapter was known.
 */
export function setCurrentCorrelationId(correlationId: string): void {
  const store = requestContextStorage.getStore();
  if (store) {
    store.correlationId = correlationId;
  }
}
