import { IndexSpec } from './index-spec.type';

export const JOB_EXECUTION_INDEXES: IndexSpec[] = [
  // Dashboard filter: "show this tenant's failed/running jobs".
  [{ tenantId: 1, status: 1 }, { name: 'tenant_status' }],
  // Dashboard default sort: most recent jobs first, per tenant.
  [{ tenantId: 1, createdAt: -1 }, { name: 'tenant_created_at' }],
  // Reverse lookup from an ingested event to the job(s) it spawned (one per
  // matched rule) — used by the event/job detail view and by replay.
  [{ webhookEventId: 1 }, { name: 'webhook_event_id' }],
];
