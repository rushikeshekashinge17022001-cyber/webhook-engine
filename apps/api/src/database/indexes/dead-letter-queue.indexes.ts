import { IndexSpec } from './index-spec.type';

export const DEAD_LETTER_QUEUE_INDEXES: IndexSpec[] = [
  // Ops-facing DLQ listing/paging, most recent first, per tenant.
  [{ tenantId: 1, createdAt: -1 }, { name: 'tenant_created_at' }],
];
