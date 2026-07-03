import { IncomingHttpHeaders } from 'node:http';

/** Express header values can be string | string[] | undefined; adapters/guards want plain string maps. */
export function normalizeHeaders(
  headers: IncomingHttpHeaders,
): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === 'string') {
      normalized[key] = value;
    } else if (Array.isArray(value)) {
      normalized[key] = value.join(',');
    }
  }
  return normalized;
}
