import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { INGESTION_DISPATCH_FAILURE_REPOSITORY } from '../../domain/repositories/ingestion-dispatch-failure.repository.interface';
import type { IIngestionDispatchFailureRepository } from '../../domain/repositories/ingestion-dispatch-failure.repository.interface';
import { AppConfig } from '../../../../config/configuration';
import {
  JOB_QUEUE_NAME,
  EVALUATE_WEBHOOK_EVENT_JOB,
} from '../../../jobs/infrastructure/queues/queue.constants';

const RECONCILE_BATCH_SIZE = 25;

/**
 * Closes the one gap IngestWebhookUseCase can't close on its own: the
 * WebhookEvent insert and the BullMQ enqueue are two separate writes to two
 * separate stores, so a Redis timeout/outage between them leaves an event
 * durably stored but never queued for evaluation. IngestWebhookUseCase
 * records that as an IngestionDispatchFailure instead of losing it; this
 * use-case is what actually retries the hand-off, on a schedule, until it
 * succeeds. See docs/adr/0005-dispatch-reconciliation.md.
 *
 * Re-adding with the same deterministic jobId (`evaluate-${webhookEventId}`,
 * matching ingest-webhook.use-case.ts) is itself safe to retry: BullMQ
 * treats adding a job with an id that already exists and hasn't completed
 * as a no-op, so a false-positive failure (the original add actually
 * reached Redis but the response timed out) does not produce a duplicate
 * evaluation.
 */
@Injectable()
export class ReconcileDispatchFailuresUseCase {
  private readonly logger = new Logger(ReconcileDispatchFailuresUseCase.name);

  constructor(
    @Inject(INGESTION_DISPATCH_FAILURE_REPOSITORY)
    private readonly dispatchFailureRepository: IIngestionDispatchFailureRepository,
    @InjectQueue(JOB_QUEUE_NAME) private readonly jobQueue: Queue,
    private readonly configService: ConfigService,
  ) {}

  async execute(): Promise<void> {
    const app = this.configService.get<AppConfig>('app');
    const maxAttempts = app?.reconciliation.maxAttempts ?? 10;
    const failures = await this.dispatchFailureRepository.findUnresolvedBatch(
      RECONCILE_BATCH_SIZE,
      maxAttempts,
    );

    for (const failure of failures) {
      try {
        await this.jobQueue.add(
          EVALUATE_WEBHOOK_EVENT_JOB,
          {
            webhookEventId: failure.webhookEventId,
            tenantId: failure.tenantId,
            correlationId: failure.correlationId,
          },
          {
            jobId: `evaluate-${failure.webhookEventId}`,
            attempts: app?.queue.maxAttempts ?? 5,
            backoff: {
              type: 'exponential',
              delay: app?.queue.backoffMs ?? 2000,
            },
          },
        );
        await this.dispatchFailureRepository.markResolved(failure.id);
        this.logger.log(
          `Reconciled dispatch for WebhookEvent ${failure.webhookEventId} after ${failure.attempts} failed attempt(s)`,
        );
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Reconciliation retry failed for WebhookEvent ${failure.webhookEventId} (attempt ${failure.attempts}): ${reason}`,
        );
        // Bump the attempt count on the same open row so this eventually
        // exceeds maxAttempts and stops being retried forever — mirrors
        // action-level dead-lettering (JOB_MAX_ATTEMPTS) for this hand-off.
        await this.dispatchFailureRepository
          .recordFailure({
            tenantId: failure.tenantId,
            webhookEventId: failure.webhookEventId,
            correlationId: failure.correlationId,
            reason,
          })
          .catch(() => undefined);
      }
    }
  }
}
