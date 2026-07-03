import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { WebhookSourceAdapter } from './webhook-source-adapter.interface';
import { verifyHmac } from './hmac.util';

/**
 * Shopify signs webhooks with HMAC-SHA256 over the raw request body,
 * base64-encoded, in the X-Shopify-Hmac-SHA256 header. Since API version
 * 2022-07 it also sends a stable X-Shopify-Webhook-Id per delivery, which
 * makes a far better idempotency/correlation key than hashing the body —
 * Shopify's own retries carry the same id.
 */
@Injectable()
export class ShopifyAdapter implements WebhookSourceAdapter {
  readonly source = 'shopify';

  verifySignature(
    rawBody: Buffer,
    headers: Record<string, string>,
    secret: string,
  ): boolean {
    return verifyHmac(
      rawBody,
      headers['x-shopify-hmac-sha256'],
      secret,
      'base64',
    );
  }

  extractEventType(
    headers: Record<string, string>,
    _payload: Record<string, unknown>,
  ): string {
    return headers['x-shopify-topic'] ?? 'unknown';
  }

  resolveIdempotencyKey(
    headers: Record<string, string>,
    rawBody: Buffer,
  ): string {
    return (
      headers['x-shopify-webhook-id'] ??
      createHash('sha256').update(rawBody).digest('hex')
    );
  }

  resolveCorrelationId(headers: Record<string, string>): string | undefined {
    return headers['x-shopify-webhook-id'];
  }
}
