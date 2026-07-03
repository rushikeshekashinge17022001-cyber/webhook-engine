import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { WebhookSourceAdapter } from './webhook-source-adapter.interface';
import { verifyHmac } from './hmac.util';

/**
 * Fallback adapter for any source without a dedicated implementation:
 * shared-secret HMAC-SHA256 (hex) over the raw body in an
 * X-Webhook-Signature header, event type from an explicit X-Event-Type
 * header or a payload field.
 */
@Injectable()
export class GenericAdapter implements WebhookSourceAdapter {
  readonly source = 'generic';

  verifySignature(
    rawBody: Buffer,
    headers: Record<string, string>,
    secret: string,
  ): boolean {
    return verifyHmac(rawBody, headers['x-webhook-signature'], secret, 'hex');
  }

  extractEventType(
    headers: Record<string, string>,
    payload: Record<string, unknown>,
  ): string {
    return (
      headers['x-event-type'] ??
      (payload.eventType as string | undefined) ??
      'unknown'
    );
  }

  resolveIdempotencyKey(
    headers: Record<string, string>,
    rawBody: Buffer,
  ): string {
    return (
      headers['x-idempotency-key'] ??
      createHash('sha256').update(rawBody).digest('hex')
    );
  }

  resolveCorrelationId(_headers: Record<string, string>): string | undefined {
    // No source-specific id — the per-request correlation id (generic
    // X-Correlation-Id header or a fresh uuid) already resolved by
    // CorrelationIdInterceptor is used as-is.
    return undefined;
  }
}
