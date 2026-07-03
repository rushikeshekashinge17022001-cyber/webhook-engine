export const JOB_DISPATCHER = Symbol('JOB_DISPATCHER');

export interface DispatchableAction {
  actionAttemptId: string;
  actionType: string;
  actionConfig: Record<string, unknown>;
}

export interface DispatchActionsInput {
  jobExecutionId: string;
  tenantId: string;
  correlationId: string;
  /** The triggering WebhookEvent's payload — actions (Phase 5) template/read from it (e.g. "notify" needs the order total). */
  payload: Record<string, unknown>;
  actions: DispatchableAction[];
}

export interface RedispatchActionInput {
  actionAttemptId: string;
  jobExecutionId: string;
  tenantId: string;
  correlationId: string;
  actionType: string;
  actionConfig: Record<string, unknown>;
  payload: Record<string, unknown>;
}

/**
 * Port the application layer depends on instead of BullMQ directly —
 * implemented by JobFlowProducerService (infrastructure/queues) using
 * BullMQ's FlowProducer: one parent job (the JobExecution) with one child
 * job per action (each becoming an ActionAttempt), so actions retry
 * independently. Keeps dispatch-actions.use-case.ts and replay-job.use-case.ts
 * free of BullMQ imports.
 */
export interface IJobDispatcher {
  dispatch(input: DispatchActionsInput): Promise<void>;
  /**
   * Enqueues a single standalone action job — no new FlowProducer parent —
   * for a JobExecution that already exists (dead-letter reprocessing:
   * retrying one action doesn't need to re-run "wait for every sibling"
   * semantics a second time). action.processor.ts recognizes these via
   * job.data.standalone and recomputes the JobExecution's aggregate status
   * itself afterward, since there's no flow parent to do it this time.
   */
  redispatchAction(input: RedispatchActionInput): Promise<void>;
}
