import { IndexSpec } from './index-spec.type';

export const AUDIT_LOG_INDEXES: IndexSpec[] = [
  // Audit trail listing/paging, most recent first, per tenant.
  [{ tenantId: 1, createdAt: -1 }, { name: 'tenant_created_at' }],
];
