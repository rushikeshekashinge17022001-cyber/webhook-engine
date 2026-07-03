export const JOB_QUEUE_NAME = 'jobs';
export const ACTION_QUEUE_NAME = 'actions';
export const JOB_FLOW_NAME = 'job-execution-flow';

/** Enqueued by ingestion (ingest-webhook.use-case.ts) straight onto the "jobs" queue — the hand-off from the HTTP request into the async pipeline. */
export const EVALUATE_WEBHOOK_EVENT_JOB = 'evaluate-webhook-event';

/** FlowProducer parent job name — one per JobExecution. */
export const JOB_EXECUTION_JOB_NAME = 'job-execution';

/** FlowProducer child job name — one per ActionAttempt. */
export const ACTION_ATTEMPT_JOB_NAME = 'action-attempt';
