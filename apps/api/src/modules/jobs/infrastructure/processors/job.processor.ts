import { Inject, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { runWithRequestContext } from '../../../../common/context/tenant-context';
import { WEBHOOK_EVENT_REPOSITORY } from '../../../ingestion/domain/repositories/webhook-event.repository.interface';
import type { IWebhookEventRepository } from '../../../ingestion/domain/repositories/webhook-event.repository.interface';
import { EvaluateRuleUseCase } from '../../../rules/application/use-cases/evaluate-rule.use-case';
import { DispatchActionsUseCase } from '../../application/use-cases/dispatch-actions.use-case';
import { FinalizeJobExecutionUseCase } from '../../application/use-cases/finalize-job-execution.use-case';
import {
  EVALUATE_WEBHOOK_EVENT_JOB,
  JOB_EXECUTION_JOB_NAME,
  JOB_QUEUE_NAME,
} from '../queues/queue.constants';

interface JobContextData {
  tenantId: string;
  correlationId: string;
}

/**
 * Handles two distinct job shapes on the same queue (BullMQ workers process
 * every job added to their queue regardless of name, so branching on
 * job.name is the normal way to give one queue multiple responsibilities):
 *
 * - EVALUATE_WEBHOOK_EVENT_JOB: enqueued directly by ingestion for every
 *   newly-stored WebhookEvent. Evaluates rules and, for each match, starts
 *   a FlowProducer flow via DispatchActionsUseCase.
 * - JOB_EXECUTION_JOB_NAME: the FlowProducer *parent* job for a match.
 *   BullMQ only runs this once every child (ActionAttempt) job has reached
 *   a terminal state (see removeDependencyOnFailure in job.flow-producer.ts),
 *   so its role is purely aggregation: recompute the JobExecution's overall
 *   status via FinalizeJobExecutionUseCase.
 *
 * Every handler re-enters the tenant/correlation AsyncLocalStorage context
 * from the job's own data — there is no ambient HTTP request here, so
 * tenantScopePlugin and the correlation-tagged logger would otherwise have
 * nothing to read.
 *
 * lockDuration/stalledInterval are left at BullMQ's documented defaults
 * (30s / 30s) — see docs/adr/0002-retry-backoff-and-flowproducer.md for the
 * crash-recovery mechanism itself (lock renewal + stalled-job detection)
 * and worker-crash-recovery.e2e-spec.ts for a proof using deliberately
 * short timeouts so the test doesn't take 30+ seconds.
 */
@Processor(JOB_QUEUE_NAME, {
  lockDuration: 30_000,
  stalledInterval: 30_000,
  concurrency: 5,
})
export class JobProcessor extends WorkerHost {
  private readonly logger = new Logger(JobProcessor.name);

  constructor(
    @Inject(WEBHOOK_EVENT_REPOSITORY)
    private readonly webhookEventRepository: IWebhookEventRepository,
    private readonly evaluateRuleUseCase: EvaluateRuleUseCase,
    private readonly dispatchActionsUseCase: DispatchActionsUseCase,
    private readonly finalizeJobExecutionUseCase: FinalizeJobExecutionUseCase,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    const data = job.data as JobContextData;
    return runWithRequestContext(
      { tenantId: data.tenantId, correlationId: data.correlationId },
      () => this.handle(job),
    );
  }

  private async handle(job: Job): Promise<void> {
    switch (job.name) {
      case EVALUATE_WEBHOOK_EVENT_JOB:
        return this.handleEvaluateWebhookEvent(job);
      case JOB_EXECUTION_JOB_NAME:
        return this.handleFinalizeJobExecution(job);
      default:
        throw new Error(
          `JobProcessor received unrecognized job name "${job.name}"`,
        );
    }
  }

  private async handleEvaluateWebhookEvent(job: Job): Promise<void> {
    const { webhookEventId } = job.data as { webhookEventId: string };
    const event = await this.webhookEventRepository.findById(webhookEventId);
    if (!event) {
      throw new Error(`WebhookEvent ${webhookEventId} not found`);
    }

    const matchedRules = await this.evaluateRuleUseCase.execute(
      event.source,
      event.eventType,
      event.payload,
    );
    this.logger.log(
      `WebhookEvent ${webhookEventId} (${event.source}/${event.eventType}) matched ${matchedRules.length} rule(s)`,
    );
    for (const rule of matchedRules) {
      await this.dispatchActionsUseCase.execute(event, rule);
    }
  }

  private async handleFinalizeJobExecution(job: Job): Promise<void> {
    const { jobExecutionId } = job.data as { jobExecutionId: string };
    await this.finalizeJobExecutionUseCase.execute(jobExecutionId);
    this.logger.log(`JobExecution ${jobExecutionId} finalized`);
  }
}
