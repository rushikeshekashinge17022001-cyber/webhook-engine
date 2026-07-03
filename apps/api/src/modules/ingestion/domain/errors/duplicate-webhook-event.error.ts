/**
 * Thrown by IWebhookEventRepository#create() when (tenantId, idempotencyKey)
 * already exists. The application layer (Phase 2) catches this and returns
 * the existing event as a 200 instead of inserting a duplicate — this is
 * the exactly-once guarantee for redelivered webhooks, backed by the unique
 * index rather than a check-then-insert race.
 */
export class DuplicateWebhookEventError extends Error {
  constructor(
    public readonly tenantId: string,
    public readonly idempotencyKey: string,
  ) {
    super(
      `WebhookEvent already exists for tenant ${tenantId} with idempotencyKey ${idempotencyKey}`,
    );
    this.name = 'DuplicateWebhookEventError';
  }
}
