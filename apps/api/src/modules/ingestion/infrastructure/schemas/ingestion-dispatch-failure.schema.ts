import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { INGESTION_DISPATCH_FAILURE_INDEXES } from '../../../../database/indexes/ingestion-dispatch-failure.indexes';

export type IngestionDispatchFailureDocument =
  HydratedDocument<IngestionDispatchFailure>;

/**
 * Its own collection (mirroring dead_letter_queue's shape) so
 * DispatchReconciliationScheduler can poll it directly rather than scanning
 * webhook_events for "no corresponding job" — which isn't reliably
 * derivable, since an event with zero matching rules never gets a
 * JobExecution either, in the success path.
 *
 * Deliberately NOT tenantScopePlugin-scoped, unlike every other tenant-
 * facing collection: this is a system-internal ledger the reconciliation
 * scheduler must scan across every tenant in one pass (it runs outside any
 * request/job context, so getCurrentTenantId() has nothing to read), and no
 * controller ever exposes it to a caller. tenantId is still stored on each
 * row so the eventual re-enqueue can restore the right tenant context.
 */
@Schema({
  timestamps: { createdAt: false, updatedAt: false },
  collection: 'ingestion_dispatch_failures',
})
export class IngestionDispatchFailure {
  @Prop({ required: true })
  tenantId!: string;

  @Prop({ required: true })
  webhookEventId!: string;

  @Prop({ required: true })
  correlationId!: string;

  @Prop({ required: true })
  lastError!: string;

  @Prop({ required: true, default: 1 })
  attempts!: number;

  @Prop({ required: true })
  failedAt!: Date;

  @Prop({ type: Date, default: null })
  resolvedAt!: Date | null;
}

export const IngestionDispatchFailureSchema = SchemaFactory.createForClass(
  IngestionDispatchFailure,
);
for (const [fields, options] of INGESTION_DISPATCH_FAILURE_INDEXES) {
  IngestionDispatchFailureSchema.index(fields, options);
}
