import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { CommonModule } from '../../../common/common.module';
import { WebhookSignatureGuard } from '../../../common/guards/webhook-signature.guard';
import { IdempotencyPipe } from '../../../common/pipes/idempotency.pipe';
import {
  WebhookEvent,
  WebhookEventSchema,
} from '../infrastructure/schemas/webhook-event.schema';
import { WebhookEventMongoRepository } from '../infrastructure/repositories/webhook-event.mongo-repository';
import { WEBHOOK_EVENT_REPOSITORY } from '../domain/repositories/webhook-event.repository.interface';
import {
  IngestionDispatchFailure,
  IngestionDispatchFailureSchema,
} from '../infrastructure/schemas/ingestion-dispatch-failure.schema';
import { IngestionDispatchFailureMongoRepository } from '../infrastructure/repositories/ingestion-dispatch-failure.mongo-repository';
import { INGESTION_DISPATCH_FAILURE_REPOSITORY } from '../domain/repositories/ingestion-dispatch-failure.repository.interface';
import { ShopifyAdapter } from '../infrastructure/adapters/shopify.adapter';
import { GenericAdapter } from '../infrastructure/adapters/generic.adapter';
import {
  WEBHOOK_SOURCE_ADAPTER,
  WebhookAdapterRegistry,
} from '../infrastructure/adapters/webhook-adapter.registry';
import { IngestWebhookUseCase } from '../application/use-cases/ingest-webhook.use-case';
import { ReconcileDispatchFailuresUseCase } from '../application/use-cases/reconcile-dispatch-failures.use-case';
import { DispatchReconciliationScheduler } from '../infrastructure/schedulers/dispatch-reconciliation.scheduler';
import { JOB_QUEUE_NAME } from '../../jobs/infrastructure/queues/queue.constants';
import { IngestionController } from './ingestion.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WebhookEvent.name, schema: WebhookEventSchema },
      {
        name: IngestionDispatchFailure.name,
        schema: IngestionDispatchFailureSchema,
      },
    ]),
    // Registering the same queue name here and in jobs.module.ts is normal
    // and supported — both point at the same Redis-backed queue; ingestion
    // only needs to *add* jobs to it, not process them.
    BullModule.registerQueue({ name: JOB_QUEUE_NAME }),
    CommonModule,
  ],
  controllers: [IngestionController],
  providers: [
    {
      provide: WEBHOOK_EVENT_REPOSITORY,
      useClass: WebhookEventMongoRepository,
    },
    {
      provide: INGESTION_DISPATCH_FAILURE_REPOSITORY,
      useClass: IngestionDispatchFailureMongoRepository,
    },
    ShopifyAdapter,
    GenericAdapter,
    {
      provide: WEBHOOK_SOURCE_ADAPTER,
      useFactory: (shopify: ShopifyAdapter, generic: GenericAdapter) => [
        shopify,
        generic,
      ],
      inject: [ShopifyAdapter, GenericAdapter],
    },
    WebhookAdapterRegistry,
    // Depends on WebhookAdapterRegistry, which only exists in this module —
    // see common.module.ts for why this isn't provided there.
    WebhookSignatureGuard,
    IdempotencyPipe,
    IngestWebhookUseCase,
    ReconcileDispatchFailuresUseCase,
    DispatchReconciliationScheduler,
  ],
  // WEBHOOK_EVENT_REPOSITORY is exported for jobs.module.ts: JobProcessor
  // needs read access to the WebhookEvent that triggered an evaluation job.
  exports: [WEBHOOK_EVENT_REPOSITORY],
})
export class IngestionModule {}
