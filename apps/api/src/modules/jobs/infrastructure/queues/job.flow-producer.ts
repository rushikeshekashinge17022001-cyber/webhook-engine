import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectFlowProducer, InjectQueue } from '@nestjs/bullmq';
import { FlowProducer, Queue } from 'bullmq';
import {
  IJobDispatcher,
  DispatchActionsInput,
  RedispatchActionInput,
} from '../../domain/ports/job-dispatcher.port';
import { AppConfig } from '../../../../config/configuration';
import {
  JOB_FLOW_NAME,
  JOB_QUEUE_NAME,
  ACTION_QUEUE_NAME,
  JOB_EXECUTION_JOB_NAME,
  ACTION_ATTEMPT_JOB_NAME,
} from './queue.constants';

/**
 * Implements IJobDispatcher with BullMQ's FlowProducer: one parent job (the
 * JobExecution, on the "jobs" queue) with one child job per action (the
 * "actions" queue, one per ActionAttempt). Each child gets its own retry
 * count and backoff, and BullMQ only marks the parent complete once every
 * child has reached a terminal state — see
 * docs/adr/0002-retry-backoff-and-flowproducer.md for why this beats a
 * single job looping over actions internally (a loop would retry the whole
 * job, including already-succeeded actions, on any single action's
 * failure, and offer no per-action failure visibility).
 *
 * Child job ids are set to the ActionAttempt's Mongo _id — a fresh
 * ActionAttempt document (and therefore a fresh id) is created for every
 * dispatch, first-run or replay, so there is never a collision. The parent
 * job id is deliberately *not* pinned to the JobExecution's Mongo _id: a
 * JobExecution can be replayed (replay-job.use-case.ts), which calls
 * dispatch() again for the *same* jobExecutionId — a fixed parent job id
 * would collide with the original flow's parent in BullMQ (job ids must be
 * unique per queue, even for completed/failed jobs). data.jobExecutionId
 * inside the job payload is what job.processor.ts actually uses to find
 * the right Mongo document; the BullMQ id itself only needs to be unique.
 */
@Injectable()
export class JobFlowProducerService implements IJobDispatcher {
  private readonly logger = new Logger(JobFlowProducerService.name);

  constructor(
    @InjectFlowProducer(JOB_FLOW_NAME)
    private readonly flowProducer: FlowProducer,
    @InjectQueue(ACTION_QUEUE_NAME) private readonly actionQueue: Queue,
    private readonly configService: ConfigService,
  ) {
    // BullModule.forRootAsync's own connection (app.module.ts) has an
    // 'error' listener, but BullMQ gives FlowProducer its own duplicated
    // Redis connection under the hood — duplicate() doesn't carry listeners
    // over, so without this, the same transient-Redis-blip-crashes-the-
    // process failure mode reappears here despite already being fixed once.
    this.flowProducer.on('error', (err) =>
      this.logger.error(`FlowProducer redis error: ${err.message}`),
    );
  }

  async dispatch(input: DispatchActionsInput): Promise<void> {
    const { attempts, backoffDelay } = this.retryOptions();

    await this.flowProducer.add({
      name: JOB_EXECUTION_JOB_NAME,
      queueName: JOB_QUEUE_NAME,
      data: {
        jobExecutionId: input.jobExecutionId,
        tenantId: input.tenantId,
        correlationId: input.correlationId,
      },
      opts: { jobId: `${input.jobExecutionId}-${randomUUID()}` },
      children: input.actions.map((action) => ({
        name: ACTION_ATTEMPT_JOB_NAME,
        queueName: ACTION_QUEUE_NAME,
        data: {
          actionAttemptId: action.actionAttemptId,
          jobExecutionId: input.jobExecutionId,
          tenantId: input.tenantId,
          correlationId: input.correlationId,
          actionType: action.actionType,
          actionConfig: action.actionConfig,
          payload: input.payload,
        },
        opts: {
          jobId: action.actionAttemptId,
          attempts,
          backoff: { type: 'exponential', delay: backoffDelay },
          // By default a permanently-failed child leaves the parent stuck
          // in "waiting-children" forever — only completed children resolve
          // a FlowProducer dependency. We want the parent's own processor
          // (JobProcessor's flow-parent handler) to run regardless, so it
          // can compute the JobExecution's real aggregate status —
          // including "dead_letter"/"failed" — via JobStatusDomainService,
          // instead of the JobExecution staying "pending" forever whenever
          // any single action exhausts its retries.
          removeDependencyOnFailure: true,
        },
      })),
    });
  }

  async redispatchAction(input: RedispatchActionInput): Promise<void> {
    const { attempts, backoffDelay } = this.retryOptions();

    await this.actionQueue.add(
      ACTION_ATTEMPT_JOB_NAME,
      {
        actionAttemptId: input.actionAttemptId,
        jobExecutionId: input.jobExecutionId,
        tenantId: input.tenantId,
        correlationId: input.correlationId,
        actionType: input.actionType,
        actionConfig: input.actionConfig,
        payload: input.payload,
        // No FlowProducer parent this time — action.processor.ts checks
        // this flag and recomputes the JobExecution's status itself once
        // this standalone attempt is terminal.
        standalone: true,
      },
      {
        jobId: input.actionAttemptId,
        attempts,
        backoff: { type: 'exponential', delay: backoffDelay },
      },
    );
  }

  private retryOptions(): { attempts: number; backoffDelay: number } {
    const app = this.configService.get<AppConfig>('app');
    return {
      attempts: app?.queue.maxAttempts ?? 5,
      backoffDelay: app?.queue.backoffMs ?? 2000,
    };
  }
}
