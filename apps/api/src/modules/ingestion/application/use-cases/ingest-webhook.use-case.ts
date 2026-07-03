import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { WEBHOOK_EVENT_REPOSITORY } from '../../domain/repositories/webhook-event.repository.interface';
import type { IWebhookEventRepository } from '../../domain/repositories/webhook-event.repository.interface';
import { WebhookEvent } from '../../domain/entities/webhook-event.entity';
import { DuplicateWebhookEventError } from '../../domain/errors/duplicate-webhook-event.error';
import { IngestWebhookDto } from '../dto/ingest-webhook.dto';
import { AppConfig } from '../../../../config/configuration';
import {
  JOB_QUEUE_NAME,
  EVALUATE_WEBHOOK_EVENT_JOB,
} from '../../../jobs/infrastructure/queues/queue.constants';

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
    @InjectQueue(JOB_QUEUE_NAME) private readonly jobQueue: Queue,
    private readonly configService: ConfigService,
  ) {}

  async execute(dto: IngestWebhookDto): Promise<IngestWebhookResult> {
    try {
      const event = await this.webhookEventRepository.create({
        tenantId: dto.tenantId,
        source: dto.source,
        eventType: dto.eventType,
        idempotencyKey: dto.idempotencyKey,
        correlationId: dto.correlationId,
        payload: dto.payload,
        headers: dto.headers,
        receivedAt: new Date(),
      });

      const app = this.configService.get<AppConfig>('app');
      await this.jobQueue.add(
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
          backoff: { type: 'exponential', delay: app?.queue.backoffMs ?? 2000 },
        },
      );

      this.logger.log(
        `Ingested ${dto.source}/${dto.eventType} as WebhookEvent ${event.id}, queued for evaluation`,
      );
      return { status: 'accepted', event };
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
  }
}
