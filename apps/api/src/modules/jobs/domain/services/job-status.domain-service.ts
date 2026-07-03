import { ActionAttempt } from '../entities/action-attempt.entity';
import { JobExecutionStatus } from '../entities/job-execution.entity';

/**
 * Derives a JobExecution's status from its ActionAttempt children — pure
 * function, no I/O. BullMQ's FlowProducer resolves the parent job only once
 * every child has reached a terminal state; this decides *which* terminal
 * status the parent should report (e.g. one action dead-lettered while
 * another succeeded is still a meaningful distinct outcome, not a plain
 * "failed").
 */
export class JobStatusDomainService {
  static deriveStatus(attempts: ActionAttempt[]): JobExecutionStatus {
    const current = JobStatusDomainService.latestAttemptPerActionSlot(attempts);

    if (current.length === 0) {
      return 'pending';
    }
    if (current.some((a) => a.status === 'pending' || a.status === 'running')) {
      return 'running';
    }
    if (current.some((a) => a.status === 'dead_letter')) {
      return 'dead_letter';
    }
    if (current.some((a) => a.status === 'failed')) {
      return 'failed';
    }
    return 'completed';
  }

  /**
   * A replay or DLQ reprocess creates a NEW ActionAttempt document rather
   * than mutating the old one — so the full history of every generation
   * stays queryable — which means findByJobExecutionId() can return
   * several documents for the same logical action slot. Only the highest
   * attemptNumber per (actionType, actionConfig) slot represents the
   * *current* state; without this, a successful replay could never clear
   * a status derived from the failed generation it replaced.
   */
  private static latestAttemptPerActionSlot(
    attempts: ActionAttempt[],
  ): ActionAttempt[] {
    const latestBySlot = new Map<string, ActionAttempt>();
    for (const attempt of attempts) {
      const slotKey = `${attempt.actionType}:${JSON.stringify(attempt.actionConfig)}`;
      const current = latestBySlot.get(slotKey);
      if (!current || attempt.attemptNumber > current.attemptNumber) {
        latestBySlot.set(slotKey, attempt);
      }
    }
    return [...latestBySlot.values()];
  }
}
