import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DEAD_LETTER_REPOSITORY } from '../../domain/repositories/dead-letter.repository.interface';
import type { IDeadLetterRepository } from '../../domain/repositories/dead-letter.repository.interface';
import { ACTION_ATTEMPT_REPOSITORY } from '../../../jobs/domain/repositories/action-attempt.repository.interface';
import type { IActionAttemptRepository } from '../../../jobs/domain/repositories/action-attempt.repository.interface';
import { JOB_DISPATCHER } from '../../../jobs/domain/ports/job-dispatcher.port';
import type { IJobDispatcher } from '../../../jobs/domain/ports/job-dispatcher.port';
import { ActionAttempt } from '../../../jobs/domain/entities/action-attempt.entity';
import { AuditService } from '../../../audit/audit.service';

/**
 * Operator-triggered retry of a single dead-lettered action. Creates a
 * fresh ActionAttempt (a new "generation", distinct from the exhausted
 * automatic-retry cycle already recorded) and enqueues it directly —
 * IJobDispatcher#redispatchAction, not #dispatch — since the JobExecution
 * already exists and reprocessing one action doesn't need a new
 * FlowProducer parent.
 *
 * Depends on ACTION_ATTEMPT_REPOSITORY and JOB_DISPATCHER from JobsModule;
 * see jobs.module.ts's forwardRef(() => ActionsModule) for why this is a
 * legitimate two-way module dependency, not an accident.
 */
@Injectable()
export class ReprocessDeadLetterUseCase {
  private readonly logger = new Logger(ReprocessDeadLetterUseCase.name);

  constructor(
    @Inject(DEAD_LETTER_REPOSITORY)
    private readonly deadLetterRepository: IDeadLetterRepository,
    @Inject(ACTION_ATTEMPT_REPOSITORY)
    private readonly actionAttemptRepository: IActionAttemptRepository,
    @Inject(JOB_DISPATCHER) private readonly jobDispatcher: IJobDispatcher,
    private readonly auditService: AuditService,
  ) {}

  async execute(
    deadLetterEntryId: string,
    triggeredBy: string,
  ): Promise<ActionAttempt> {
    const entry = await this.deadLetterRepository.findById(deadLetterEntryId);
    if (!entry) {
      throw new NotFoundException(
        `DeadLetterQueue entry ${deadLetterEntryId} not found`,
      );
    }

    const originalAttempt = await this.actionAttemptRepository.findById(
      entry.actionAttemptId,
    );
    const nextAttemptNumber = (originalAttempt?.attemptNumber ?? 0) + 1;

    const newAttempt = await this.actionAttemptRepository.create({
      tenantId: entry.tenantId,
      jobExecutionId: entry.jobExecutionId,
      actionType: entry.actionType,
      actionConfig: entry.actionConfig,
      attemptNumber: nextAttemptNumber,
      correlationId: entry.correlationId,
    });

    await this.jobDispatcher.redispatchAction({
      actionAttemptId: newAttempt.id,
      jobExecutionId: entry.jobExecutionId,
      tenantId: entry.tenantId,
      correlationId: entry.correlationId,
      actionType: entry.actionType,
      actionConfig: entry.actionConfig,
      payload: entry.payload,
    });

    await this.auditService.record({
      tenantId: entry.tenantId,
      action: 'dead_letter.reprocessed',
      entityType: 'DeadLetterQueue',
      entityId: entry.id,
      actor: triggeredBy,
      metadata: {
        newActionAttemptId: newAttempt.id,
        jobExecutionId: entry.jobExecutionId,
      },
    });

    this.logger.log(
      `DeadLetterQueue entry ${entry.id} reprocessed by "${triggeredBy}" as ActionAttempt ${newAttempt.id}`,
    );

    return newAttempt;
  }
}
