import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { JOB_EXECUTION_REPOSITORY } from '../../domain/repositories/job-execution.repository.interface';
import type { IJobExecutionRepository } from '../../domain/repositories/job-execution.repository.interface';
import { ACTION_ATTEMPT_REPOSITORY } from '../../domain/repositories/action-attempt.repository.interface';
import type { IActionAttemptRepository } from '../../domain/repositories/action-attempt.repository.interface';
import { JOB_REPLAY_REPOSITORY } from '../../domain/repositories/job-replay.repository.interface';
import type { IJobReplayRepository } from '../../domain/repositories/job-replay.repository.interface';
import { JOB_DISPATCHER } from '../../domain/ports/job-dispatcher.port';
import type { IJobDispatcher } from '../../domain/ports/job-dispatcher.port';
import { JobExecution } from '../../domain/entities/job-execution.entity';
import { WEBHOOK_EVENT_REPOSITORY } from '../../../ingestion/domain/repositories/webhook-event.repository.interface';
import type { IWebhookEventRepository } from '../../../ingestion/domain/repositories/webhook-event.repository.interface';
import { AuditService } from '../../../audit/audit.service';

/**
 * Re-runs every not-yet-succeeded action on a JobExecution — a full replay,
 * distinct from actions/reprocess-dead-letter.use-case.ts (which retries
 * exactly one action). Already-succeeded actions are left alone: a rule
 * with two actions where one succeeded and one dead-lettered should not
 * re-notify Slack a second time just because the CRM update needs another
 * try.
 *
 * Re-enters the same path a fresh event uses: fresh ActionAttempt records
 * (a new "generation", attemptNumber+1) dispatched through
 * IJobDispatcher#dispatch — a real FlowProducer parent+children flow, not
 * the single-action redispatchAction() the DLQ reprocess endpoint uses,
 * because a replay can cover multiple actions and needs the "wait for all
 * of them" aggregation semantics again.
 */
@Injectable()
export class ReplayJobUseCase {
  private readonly logger = new Logger(ReplayJobUseCase.name);

  constructor(
    @Inject(JOB_EXECUTION_REPOSITORY)
    private readonly jobExecutionRepository: IJobExecutionRepository,
    @Inject(ACTION_ATTEMPT_REPOSITORY)
    private readonly actionAttemptRepository: IActionAttemptRepository,
    @Inject(JOB_REPLAY_REPOSITORY)
    private readonly jobReplayRepository: IJobReplayRepository,
    @Inject(JOB_DISPATCHER) private readonly jobDispatcher: IJobDispatcher,
    @Inject(WEBHOOK_EVENT_REPOSITORY)
    private readonly webhookEventRepository: IWebhookEventRepository,
    private readonly auditService: AuditService,
  ) {}

  async execute(
    jobExecutionId: string,
    triggeredBy: string,
  ): Promise<JobExecution> {
    const jobExecution =
      await this.jobExecutionRepository.findById(jobExecutionId);
    if (!jobExecution) {
      throw new NotFoundException(`JobExecution ${jobExecutionId} not found`);
    }

    const existingAttempts =
      await this.actionAttemptRepository.findByJobExecutionId(jobExecutionId);
    const toReplay = existingAttempts.filter(
      (attempt) => attempt.status !== 'succeeded',
    );
    if (toReplay.length === 0) {
      throw new BadRequestException(
        'JobExecution has no failed or pending actions to replay',
      );
    }

    const webhookEvent = await this.webhookEventRepository.findById(
      jobExecution.webhookEventId,
    );
    if (!webhookEvent) {
      throw new NotFoundException(
        `WebhookEvent ${jobExecution.webhookEventId} not found`,
      );
    }

    const newAttempts = await Promise.all(
      toReplay.map((attempt) =>
        this.actionAttemptRepository.create({
          tenantId: jobExecution.tenantId,
          jobExecutionId: jobExecution.id,
          actionType: attempt.actionType,
          actionConfig: attempt.actionConfig,
          attemptNumber: attempt.attemptNumber + 1,
          correlationId: jobExecution.correlationId,
        }),
      ),
    );

    await this.jobDispatcher.dispatch({
      jobExecutionId: jobExecution.id,
      tenantId: jobExecution.tenantId,
      correlationId: jobExecution.correlationId,
      payload: webhookEvent.payload,
      actions: newAttempts.map((attempt) => ({
        actionAttemptId: attempt.id,
        actionType: attempt.actionType,
        actionConfig: attempt.actionConfig,
      })),
    });

    // Signals "in progress again" immediately; the flow's parent job
    // (job.processor.ts) recomputes the real terminal status once every
    // replayed action is terminal, same as a first-run dispatch.
    const updatedJobExecution = await this.jobExecutionRepository.updateStatus(
      jobExecution.id,
      'pending',
    );

    const replay = await this.jobReplayRepository.create({
      tenantId: jobExecution.tenantId,
      jobExecutionId: jobExecution.id,
      triggeredBy,
      correlationId: jobExecution.correlationId,
      resultingActionAttemptIds: newAttempts.map((attempt) => attempt.id),
    });

    await this.auditService.record({
      tenantId: jobExecution.tenantId,
      action: 'job.replayed',
      entityType: 'JobExecution',
      entityId: jobExecution.id,
      actor: triggeredBy,
      metadata: {
        replayId: replay.id,
        resultingActionAttemptIds: newAttempts.map((attempt) => attempt.id),
      },
    });

    this.logger.log(
      `JobExecution ${jobExecution.id} replayed by "${triggeredBy}" — ${newAttempts.length} action(s) re-dispatched`,
    );

    return updatedJobExecution;
  }
}
