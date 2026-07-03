export type JobExecutionStatus =
  'pending' | 'running' | 'completed' | 'failed' | 'dead_letter';

export interface JobExecutionProps {
  id: string;
  tenantId: string;
  webhookEventId: string;
  ruleId: string;
  ruleVersion: number;
  correlationId: string;
  status: JobExecutionStatus;
  actionCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/** One per (WebhookEvent, Rule) match. Mutable — status advances as its ActionAttempt children complete. */
export class JobExecution {
  readonly id: string;
  readonly tenantId: string;
  readonly webhookEventId: string;
  readonly ruleId: string;
  readonly ruleVersion: number;
  readonly correlationId: string;
  readonly status: JobExecutionStatus;
  readonly actionCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(props: JobExecutionProps) {
    this.id = props.id;
    this.tenantId = props.tenantId;
    this.webhookEventId = props.webhookEventId;
    this.ruleId = props.ruleId;
    this.ruleVersion = props.ruleVersion;
    this.correlationId = props.correlationId;
    this.status = props.status;
    this.actionCount = props.actionCount;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }
}
