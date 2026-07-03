import { IngestionDispatchFailure } from '../entities/ingestion-dispatch-failure.entity';

export const INGESTION_DISPATCH_FAILURE_REPOSITORY = Symbol(
  'INGESTION_DISPATCH_FAILURE_REPOSITORY',
);

export interface RecordDispatchFailureInput {
  tenantId: string;
  webhookEventId: string;
  correlationId: string;
  reason: string;
}

export interface IIngestionDispatchFailureRepository {
  /**
   * Upsert on the open (unresolved) row for this webhookEventId — a second
   * failed retry for the same event bumps `attempts`/`lastError` on the
   * existing row rather than creating a duplicate.
   */
  recordFailure(input: RecordDispatchFailureInput): Promise<void>;
  findUnresolvedBatch(
    limit: number,
    maxAttempts: number,
  ): Promise<IngestionDispatchFailure[]>;
  markResolved(id: string): Promise<void>;
}
