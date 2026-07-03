import { IndexSpec } from './index-spec.type';

export const WEBHOOK_EVENT_INDEXES: IndexSpec[] = [
  // Exactly-once ingestion: this is what makes dedup real, not documented
  // intent. A second insert with the same (tenantId, idempotencyKey) throws
  // a duplicate-key error (E11000), which the repository translates into
  // "already processed" instead of creating a second WebhookEvent.
  [
    { tenantId: 1, idempotencyKey: 1 },
    { unique: true, name: 'uniq_tenant_idempotency' },
  ],
  // Listing a tenant's recent events, most-recent-first.
  [{ tenantId: 1, receivedAt: -1 }, { name: 'tenant_received_at' }],
];
