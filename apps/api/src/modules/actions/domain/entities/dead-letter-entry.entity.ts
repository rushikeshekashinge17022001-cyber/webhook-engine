export interface DeadLetterEntryProps {
  id: string;
  tenantId: string;
  jobExecutionId: string;
  actionAttemptId: string;
  actionType: string;
  actionConfig: Record<string, unknown>;
  /** The triggering WebhookEvent's payload, captured at dead-letter time — so this entry is reprocessable standalone, without reconstructing state from job history. */
  payload: Record<string, unknown>;
  lastError: string;
  attemptsMade: number;
  correlationId: string;
  createdAt: Date;
}

/**
 * Its own collection, not just a status enum value on JobExecution — so it
 * is independently queryable and reprocessable by an operator without
 * reconstructing state from job history.
 */
export class DeadLetterEntry {
  readonly id: string;
  readonly tenantId: string;
  readonly jobExecutionId: string;
  readonly actionAttemptId: string;
  readonly actionType: string;
  readonly actionConfig: Record<string, unknown>;
  readonly payload: Record<string, unknown>;
  readonly lastError: string;
  readonly attemptsMade: number;
  readonly correlationId: string;
  readonly createdAt: Date;

  constructor(props: DeadLetterEntryProps) {
    this.id = props.id;
    this.tenantId = props.tenantId;
    this.jobExecutionId = props.jobExecutionId;
    this.actionAttemptId = props.actionAttemptId;
    this.actionType = props.actionType;
    this.actionConfig = props.actionConfig;
    this.payload = props.payload;
    this.lastError = props.lastError;
    this.attemptsMade = props.attemptsMade;
    this.correlationId = props.correlationId;
    this.createdAt = props.createdAt;
  }
}
