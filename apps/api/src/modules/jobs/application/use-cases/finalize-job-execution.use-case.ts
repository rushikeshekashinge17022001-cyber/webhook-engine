import { Inject, Injectable } from '@nestjs/common';
import { ACTION_ATTEMPT_REPOSITORY } from '../../domain/repositories/action-attempt.repository.interface';
import type { IActionAttemptRepository } from '../../domain/repositories/action-attempt.repository.interface';
import { JOB_EXECUTION_REPOSITORY } from '../../domain/repositories/job-execution.repository.interface';
import type { IJobExecutionRepository } from '../../domain/repositories/job-execution.repository.interface';
import { JobStatusDomainService } from '../../domain/services/job-status.domain-service';

/**
 * Recomputes a JobExecution's aggregate status from its current
 * ActionAttempts and persists it. Shared by job.processor.ts's flow-parent
 * handler (runs once BullMQ says every sibling action is terminal) and
 * action.processor.ts's standalone-redispatch path (dead-letter reprocess
 * has no flow parent to trigger recomputation, so it calls this directly).
 */
@Injectable()
export class FinalizeJobExecutionUseCase {
  constructor(
    @Inject(ACTION_ATTEMPT_REPOSITORY)
    private readonly actionAttemptRepository: IActionAttemptRepository,
    @Inject(JOB_EXECUTION_REPOSITORY)
    private readonly jobExecutionRepository: IJobExecutionRepository,
  ) {}

  async execute(jobExecutionId: string): Promise<void> {
    const attempts =
      await this.actionAttemptRepository.findByJobExecutionId(jobExecutionId);
    const status = JobStatusDomainService.deriveStatus(attempts);
    await this.jobExecutionRepository.updateStatus(jobExecutionId, status);
  }
}
