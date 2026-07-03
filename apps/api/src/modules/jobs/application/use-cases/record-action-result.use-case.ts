import { Inject, Injectable } from '@nestjs/common';
import { ACTION_ATTEMPT_REPOSITORY } from '../../domain/repositories/action-attempt.repository.interface';
import type { IActionAttemptRepository } from '../../domain/repositories/action-attempt.repository.interface';
import type { ActionAttemptStatus } from '../../domain/entities/action-attempt.entity';

/**
 * Called by action.processor.ts whenever an ActionAttempt reaches a
 * terminal state for its current try (succeeded, or failed/dead_letter on
 * the last allowed try). Persists the result only — the parent
 * JobExecution's aggregate status is recomputed by job.processor.ts's
 * flow-parent handler, which BullMQ only runs once every sibling attempt
 * is itself terminal, so recomputing here would race it.
 */
@Injectable()
export class RecordActionResultUseCase {
  constructor(
    @Inject(ACTION_ATTEMPT_REPOSITORY)
    private readonly actionAttemptRepository: IActionAttemptRepository,
  ) {}

  async execute(
    actionAttemptId: string,
    status: ActionAttemptStatus,
    error?: string,
  ): Promise<void> {
    await this.actionAttemptRepository.updateStatus(
      actionAttemptId,
      status,
      error,
    );
  }
}
