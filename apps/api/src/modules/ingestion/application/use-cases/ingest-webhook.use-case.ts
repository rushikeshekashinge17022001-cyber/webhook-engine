import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { WEBHOOK_EVENT_REPOSITORY } from '../../domain/repositories/webhook-event.repository.interface';
import type { IWebhookEventRepository } from '../../domain/repositories/webhook-event.repository.interface';
import { INGESTION_DISPATCH_FAILURE_REPOSITORY } from '../../domain/repositories/ingestion-dispatch-failure.repository.interface';
import type { IIngestionDispatchFailureRepository } from '../../domain/repositories/ingestion-dispatch-failure.repository.interface';
import { WebhookEvent } from '../../domain/entities/webhook-event.entity';
import { DuplicateWebhookEventError } from '../../domain/errors/duplicate-webhook-event.error';
import { IngestWebhookDto } from '../dto/ingest-webhook.dto';
import { AppConfig } from '../../../../config/configuration';
import {
  JOB_QUEUE_NAME,
  EVALUATE_WEBHOOK_EVENT_JOB,
} from '../../../jobs/infrastructure/queues/queue.constants';

class EnqueueTimeoutError extends Error {}

export type IngestWebhookResult =
  | { status: 'accepted'; event: WebhookEvent }
  | { status: 'duplicate'; tenantId: string; idempotencyKey: string };

/**
 * The unique index on (tenantId, idempotencyKey) — not a check-then-insert
 * race — is what makes this idempotent: create() either succeeds once or
 * throws DuplicateWebhookEventError, which we treat as a successful
 * no-op rather than an error. The caller (ingestion.controller.ts) still
 * gets a fast ack either way.
 *
 * Ingestion's job ends here: a newly-accepted event is durably stored, and
 * a job is enqueued to trigger rule evaluation — the HTTP response does not
 * wait for evaluation or action dispatch to happen (those run in
 * job.processor.ts, outside the request).
 */
@Injectable()
export class IngestWebhookUseCase {
  private readonly logger = new Logger(IngestWebhookUseCase.name);

  constructor(
    @Inject(WEBHOOK_EVENT_REPOSITORY)
    private readonly webhookEventRepository: IWebhookEventRepository,
    @Inject(INGESTION_DISPATCH_FAILURE_REPOSITORY)
    private readonly dispatchFailureRepository: IIngestionDispatchFailureRepository,
    @InjectQueue(JOB_QUEUE_NAME) private readonly jobQueue: Queue,
    private readonly configService: ConfigService,
  ) {}

  async execute(dto: IngestWebhookDto): Promise<IngestWebhookResult> {
    let event: WebhookEvent;
    try {
      event = await this.webhookEventRepository.create({
        tenantId: dto.tenantId,
        source: dto.source,
        eventType: dto.eventType,
        idempotencyKey: dto.idempotencyKey,
        correlationId: dto.correlationId,
        payload: dto.payload,
        headers: dto.headers,
        receivedAt: new Date(),
      });
    } catch (error) {
      if (error instanceof DuplicateWebhookEventError) {
        this.logger.log(
          `Duplicate delivery for idempotencyKey "${dto.idempotencyKey}" — acked without reprocessing`,
        );
        return {
          status: 'duplicate',
          tenantId: dto.tenantId,
          idempotencyKey: dto.idempotencyKey,
        };
      }
      throw error;
    }

    // The event is durably stored the moment create() above returns — that
    // is what "received" means, and it's what the ack below reflects.
    // Enqueueing is a second, separate write to a second store (Redis) and
    // must not be allowed to block or fail the ack: the shared BullMQ Redis
    // connection is configured with maxRetriesPerRequest: null (required
    // for BullMQ's blocking commands elsewhere), which means a plain
    // `await jobQueue.add()` would hang — not fail fast — for as long as
    // Redis stays unreachable, directly defeating "acknowledged fast." The
    // timeout bounds that; a failure here (timeout or thrown error) is
    // recorded instead of losing the hand-off, and DispatchReconciliation-
    // Scheduler retries it until it succeeds. See
    // docs/adr/0005-dispatch-reconciliation.md.
    await this.enqueueEvaluation(event).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to enqueue evaluation for WebhookEvent ${event.id}: ${reason} — recording for reconciliation`,
      );
      return this.dispatchFailureRepository
        .recordFailure({
          tenantId: event.tenantId,
          webhookEventId: event.id,
          correlationId: event.correlationId,
          reason,
        })
        .catch((recordError: unknown) => {
          // Last resort: both the enqueue and the failure record failed.
          // Nothing left to do but make it loud — the event itself is safe
          // (durably stored), but it now needs an operator to notice.
          this.logger.error(
            `Failed to record dispatch failure for WebhookEvent ${event.id} — this event will not be auto-reconciled: ${
              recordError instanceof Error
                ? recordError.message
                : String(recordError)
            }`,
          );
        });
    });

    this.logger.log(
      `Ingested ${dto.source}/${dto.eventType} as WebhookEvent ${event.id}`,
    );
    return { status: 'accepted', event };
  }

  private async enqueueEvaluation(event: WebhookEvent): Promise<void> {
    const app = this.configService.get<AppConfig>('app');
    const timeoutMs = app?.webhook.enqueueTimeoutMs ?? 3000;

    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new EnqueueTimeoutError(`Enqueue timed out after ${timeoutMs}ms`),
          ),
        timeoutMs,
      );
    });

    try {
      await Promise.race([
        this.jobQueue.add(
          EVALUATE_WEBHOOK_EVENT_JOB,
          {
            webhookEventId: event.id,
            tenantId: event.tenantId,
            correlationId: event.correlationId,
          },
          {
            // BullMQ rejects ":" in custom job ids (reserved for its own
            // Redis key namespacing) — hence "-", not the more conventional ":".
            jobId: `evaluate-${event.id}`,
            attempts: app?.queue.maxAttempts ?? 5,
            backoff: {
              type: 'exponential',
              delay: app?.queue.backoffMs ?? 2000,
            },
          },
        ),
        timeout,
      ]);
    } finally {
      clearTimeout(timer!);
    }
  }
}
