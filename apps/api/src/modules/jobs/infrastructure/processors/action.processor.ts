import { Inject, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { runWithRequestContext } from '../../../../common/context/tenant-context';
import { ExecuteActionUseCase } from '../../../actions/application/use-cases/execute-action.use-case';
import { DEAD_LETTER_REPOSITORY } from '../../../actions/domain/repositories/dead-letter.repository.interface';
import type { IDeadLetterRepository } from '../../../actions/domain/repositories/dead-letter.repository.interface';
import { RecordActionResultUseCase } from '../../application/use-cases/record-action-result.use-case';
import { FinalizeJobExecutionUseCase } from '../../application/use-cases/finalize-job-execution.use-case';
import { ACTION_QUEUE_NAME } from '../queues/queue.constants';

interface ActionJobData {
  actionAttemptId: string;
  jobExecutionId: string;
  tenantId: string;
  correlationId: string;
  actionType: string;
  actionConfig: Record<string, unknown>;
  payload: Record<string, unknown>;
  /** Set by IJobDispatcher#redispatchAction (dead-letter reprocess) — no FlowProducer parent exists to finalize the JobExecution this time, so this processor does it directly once the attempt is terminal. */
  standalone?: boolean;
}

/**
 * Processes one FlowProducer child job — one ActionAttempt. On failure,
 * BullMQ itself retries per the job's own attempts/backoff (set at
 * dispatch time in job.flow-producer.ts) independently of every sibling
 * action. Only once THIS job's own attempts are exhausted does it become a
 * permanent failure: at that point we write a DeadLetterQueue entry so the
 * failure is independently queryable/reprocessable by an operator, rather
 * than silently dropped or only visible as a BullMQ-internal failure.
 */
@Processor(ACTION_QUEUE_NAME, {
  lockDuration: 30_000,
  stalledInterval: 30_000,
  concurrency: 10,
})
export class ActionProcessor extends WorkerHost {
  private readonly logger = new Logger(ActionProcessor.name);

  constructor(
    private readonly executeActionUseCase: ExecuteActionUseCase,
    private readonly recordActionResultUseCase: RecordActionResultUseCase,
    private readonly finalizeJobExecutionUseCase: FinalizeJobExecutionUseCase,
    @Inject(DEAD_LETTER_REPOSITORY)
    private readonly deadLetterRepository: IDeadLetterRepository,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    const data = job.data as ActionJobData;
    return runWithRequestContext(
      { tenantId: data.tenantId, correlationId: data.correlationId },
      () => this.handle(job, data),
    );
  }

  private async handle(job: Job, data: ActionJobData): Promise<void> {
    try {
      const result = await this.executeActionUseCase.execute(
        data.actionType,
        data.actionConfig,
        data.payload,
      );
      if (!result.success) {
        throw new Error(
          result.error ??
            `Action "${data.actionType}" reported failure with no error message`,
        );
      }
      await this.recordActionResultUseCase.execute(
        data.actionAttemptId,
        'succeeded',
      );
      this.logger.log(
        `ActionAttempt ${data.actionAttemptId} (${data.actionType}) succeeded`,
      );
      if (data.standalone) {
        await this.finalizeJobExecutionUseCase.execute(data.jobExecutionId);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const attemptsAllowed = job.opts.attempts ?? 1;
      const isFinalAttempt = job.attemptsMade + 1 >= attemptsAllowed;

      if (isFinalAttempt) {
        await this.recordActionResultUseCase.execute(
          data.actionAttemptId,
          'dead_letter',
          message,
        );
        await this.deadLetterRepository.create({
          tenantId: data.tenantId,
          jobExecutionId: data.jobExecutionId,
          actionAttemptId: data.actionAttemptId,
          actionType: data.actionType,
          actionConfig: data.actionConfig,
          payload: data.payload,
          lastError: message,
          attemptsMade: job.attemptsMade + 1,
          correlationId: data.correlationId,
        });
        this.logger.warn(
          `ActionAttempt ${data.actionAttemptId} (${data.actionType}) exhausted ${job.attemptsMade + 1} attempt(s), dead-lettered: ${message}`,
        );
        if (data.standalone) {
          await this.finalizeJobExecutionUseCase.execute(data.jobExecutionId);
        }
      } else {
        await this.recordActionResultUseCase.execute(
          data.actionAttemptId,
          'failed',
          message,
        );
        this.logger.warn(
          `ActionAttempt ${data.actionAttemptId} (${data.actionType}) failed attempt ${job.attemptsMade + 1}/${attemptsAllowed}: ${message}`,
        );
      }

      // Rethrow so BullMQ records this attempt as failed and, if attempts
      // remain, schedules the next try per the job's backoff — we only
      // decide what to persist on our side, not whether BullMQ retries.
      throw error;
    }
  }
}
