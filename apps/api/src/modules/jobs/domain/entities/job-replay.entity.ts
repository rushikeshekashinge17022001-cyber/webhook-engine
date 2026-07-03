export interface JobReplayProps {
  id: string;
  tenantId: string;
  jobExecutionId: string;
  triggeredBy: string;
  triggeredAt: Date;
  correlationId: string;
  resultingActionAttemptIds: string[];
}

/**
 * Audit trail of replay operations, separate from ActionAttempt so "someone
 * replayed this job" is a queryable, permanent fact rather than something
 * inferred from attempt counts (which would be ambiguous — a rule retrying
 * naturally also produces multiple attempts).
 */
export class JobReplay {
  readonly id: string;
  readonly tenantId: string;
  readonly jobExecutionId: string;
  readonly triggeredBy: string;
  readonly triggeredAt: Date;
  readonly correlationId: string;
  readonly resultingActionAttemptIds: string[];

  constructor(props: JobReplayProps) {
    this.id = props.id;
    this.tenantId = props.tenantId;
    this.jobExecutionId = props.jobExecutionId;
    this.triggeredBy = props.triggeredBy;
    this.triggeredAt = props.triggeredAt;
    this.correlationId = props.correlationId;
    this.resultingActionAttemptIds = props.resultingActionAttemptIds;
  }
}
