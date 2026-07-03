export type ActionAttemptStatus =
  'pending' | 'running' | 'succeeded' | 'failed' | 'dead_letter';

export interface ActionAttemptProps {
  id: string;
  tenantId: string;
  jobExecutionId: string;
  actionType: string;
  actionConfig: Record<string, unknown>;
  status: ActionAttemptStatus;
  attemptNumber: number;
  correlationId: string;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * One per action within a JobExecution — a rule with two actions produces
 * two ActionAttempt records, so partial success (one action succeeded, one
 * failed) is directly queryable rather than inferred.
 */
export class ActionAttempt {
  readonly id: string;
  readonly tenantId: string;
  readonly jobExecutionId: string;
  readonly actionType: string;
  readonly actionConfig: Record<string, unknown>;
  readonly status: ActionAttemptStatus;
  readonly attemptNumber: number;
  readonly correlationId: string;
  readonly error?: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(props: ActionAttemptProps) {
    this.id = props.id;
    this.tenantId = props.tenantId;
    this.jobExecutionId = props.jobExecutionId;
    this.actionType = props.actionType;
    this.actionConfig = props.actionConfig;
    this.status = props.status;
    this.attemptNumber = props.attemptNumber;
    this.correlationId = props.correlationId;
    this.error = props.error;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }
}
