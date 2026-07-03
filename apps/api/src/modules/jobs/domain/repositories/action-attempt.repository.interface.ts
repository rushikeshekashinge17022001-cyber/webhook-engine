import {
  ActionAttempt,
  ActionAttemptStatus,
} from '../entities/action-attempt.entity';

export const ACTION_ATTEMPT_REPOSITORY = Symbol('ACTION_ATTEMPT_REPOSITORY');

export interface NewActionAttempt {
  tenantId: string;
  jobExecutionId: string;
  actionType: string;
  actionConfig: Record<string, unknown>;
  attemptNumber: number;
  correlationId: string;
}

export interface IActionAttemptRepository {
  create(attempt: NewActionAttempt): Promise<ActionAttempt>;
  findById(id: string): Promise<ActionAttempt | null>;
  findByJobExecutionId(jobExecutionId: string): Promise<ActionAttempt[]>;
  updateStatus(
    id: string,
    status: ActionAttemptStatus,
    error?: string,
  ): Promise<ActionAttempt>;
}
