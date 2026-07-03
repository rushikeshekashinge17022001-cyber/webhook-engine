import { IndexSpec } from './index-spec.type';

export const INGESTION_DISPATCH_FAILURE_INDEXES: IndexSpec[] = [
  // DispatchReconciliationScheduler's poll query: unresolved failures, oldest
  // first, is exactly resolvedAt: null ordered by failedAt.
  [{ resolvedAt: 1, failedAt: 1 }, { name: 'unresolved_failed_at' }],
  // One open failure per WebhookEvent — a second enqueue failure for the
  // same event (e.g. two ingest retries both losing the Redis race) updates
  // the existing row instead of piling up duplicates.
  [
    { webhookEventId: 1 },
    {
      unique: true,
      partialFilterExpression: { resolvedAt: null },
      name: 'uniq_open_webhook_event',
    },
  ],
];
