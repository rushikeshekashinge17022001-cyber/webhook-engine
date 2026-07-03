import { Inject, Injectable } from '@nestjs/common';
import { JOB_EXECUTION_REPOSITORY } from '../../domain/repositories/job-execution.repository.interface';
import type { IJobExecutionRepository } from '../../domain/repositories/job-execution.repository.interface';
import { ACTION_ATTEMPT_REPOSITORY } from '../../domain/repositories/action-attempt.repository.interface';
import type { IActionAttemptRepository } from '../../domain/repositories/action-attempt.repository.interface';
import { JOB_DISPATCHER } from '../../domain/ports/job-dispatcher.port';
import type { IJobDispatcher } from '../../domain/ports/job-dispatcher.port';
import { JobExecution } from '../../domain/entities/job-execution.entity';
import { Rule } from '../../../rules/domain/entities/rule.entity';
import { WebhookEvent } from '../../../ingestion/domain/entities/webhook-event.entity';

/**
 * One per (WebhookEvent, Rule) match: creates the JobExecution, then one
 * 'pending' ActionAttempt per rule.actions[i], then hands the whole set to
 * IJobDispatcher — one FlowProducer parent with one child per action, so
 * each action retries independently (docs/adr/0002).
 */
@Injectable()
export class DispatchActionsUseCase {
  constructor(
    @Inject(JOB_EXECUTION_REPOSITORY)
    private readonly jobExecutionRepository: IJobExecutionRepository,
    @Inject(ACTION_ATTEMPT_REPOSITORY)
    private readonly actionAttemptRepository: IActionAttemptRepository,
    @Inject(JOB_DISPATCHER) private readonly jobDispatcher: IJobDispatcher,
  ) {}

  async execute(webhookEvent: WebhookEvent, rule: Rule): Promise<JobExecution> {
    const jobExecution = await this.jobExecutionRepository.create({
      tenantId: webhookEvent.tenantId,
      webhookEventId: webhookEvent.id,
      ruleId: rule.id,
      ruleVersion: rule.version,
      correlationId: webhookEvent.correlationId,
      actionCount: rule.actions.length,
    });

    const actionAttempts = await Promise.all(
      rule.actions.map((action) =>
        this.actionAttemptRepository.create({
          tenantId: webhookEvent.tenantId,
          jobExecutionId: jobExecution.id,
          actionType: action.type,
          actionConfig: action.config,
          attemptNumber: 1,
          correlationId: webhookEvent.correlationId,
        }),
      ),
    );

    await this.jobDispatcher.dispatch({
      jobExecutionId: jobExecution.id,
      tenantId: webhookEvent.tenantId,
      correlationId: webhookEvent.correlationId,
      payload: webhookEvent.payload,
      actions: actionAttempts.map((attempt) => ({
        actionAttemptId: attempt.id,
        actionType: attempt.actionType,
        actionConfig: attempt.actionConfig,
      })),
    });

    return jobExecution;
  }
}
