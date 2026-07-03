export interface Tenant {
  _id: string;
  name: string;
  slug: string;
  active: boolean;
  createdAt: string;
}

export type JobExecutionStatus = "pending" | "running" | "completed" | "failed" | "dead_letter";
export type ActionAttemptStatus = "pending" | "running" | "succeeded" | "failed" | "dead_letter";

export interface JobExecutionSummary {
  id: string;
  tenantId: string;
  webhookEventId: string;
  ruleId: string;
  ruleVersion: number;
  correlationId: string;
  status: JobExecutionStatus;
  actionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ActionAttemptSummary {
  id: string;
  actionType: string;
  status: ActionAttemptStatus;
  attemptNumber: number;
  error?: string;
}

export interface JobStatusDetail {
  id: string;
  tenantId: string;
  webhookEventId: string;
  ruleId: string;
  correlationId: string;
  status: JobExecutionStatus;
  actions: ActionAttemptSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface JobReplay {
  id: string;
  tenantId: string;
  jobExecutionId: string;
  triggeredBy: string;
  triggeredAt: string;
  correlationId: string;
  resultingActionAttemptIds: string[];
}

export interface RuleCondition {
  field: string;
  operator: string;
  value: unknown;
}

export interface RuleAction {
  type: string;
  config: Record<string, unknown>;
}

export interface Rule {
  id: string;
  tenantId: string;
  name: string;
  source: string;
  eventType: string;
  conditions: RuleCondition[];
  actions: RuleAction[];
  active: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRuleInput {
  name: string;
  source: string;
  eventType: string;
  conditions: RuleCondition[];
  actions: RuleAction[];
}

export interface AuditLogEntry {
  _id: string;
  tenantId: string;
  action: string;
  entityType: string;
  entityId: string;
  actor?: string;
  correlationId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface DeadLetterEntry {
  id: string;
  tenantId: string;
  jobExecutionId: string;
  actionAttemptId: string;
  actionType: string;
  actionConfig: Record<string, unknown>;
  payload: Record<string, unknown>;
  lastError: string;
  attemptsMade: number;
  correlationId: string;
  createdAt: string;
}
