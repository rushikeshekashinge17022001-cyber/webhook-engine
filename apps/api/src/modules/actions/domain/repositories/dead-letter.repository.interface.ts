import { DeadLetterEntry } from '../entities/dead-letter-entry.entity';

export const DEAD_LETTER_REPOSITORY = Symbol('DEAD_LETTER_REPOSITORY');

export interface NewDeadLetterEntry {
  tenantId: string;
  jobExecutionId: string;
  actionAttemptId: string;
  actionType: string;
  actionConfig: Record<string, unknown>;
  payload: Record<string, unknown>;
  lastError: string;
  attemptsMade: number;
  correlationId: string;
}

export interface IDeadLetterRepository {
  create(entry: NewDeadLetterEntry): Promise<DeadLetterEntry>;
  findById(id: string): Promise<DeadLetterEntry | null>;
  findMany(): Promise<DeadLetterEntry[]>;
}
