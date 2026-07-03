import { IndexSpec } from './index-spec.type';

export const RULE_INDEXES: IndexSpec[] = [
  // The evaluation engine's hot path: "which active rules match this
  // (source, eventType) for this tenant" runs once per ingested event, so
  // this compound index covers the query without a collection scan.
  [
    { tenantId: 1, source: 1, eventType: 1, active: 1 },
    { name: 'tenant_source_eventtype_active' },
  ],
];
