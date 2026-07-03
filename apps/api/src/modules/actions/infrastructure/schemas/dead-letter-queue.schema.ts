import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { tenantScopePlugin } from '../../../../common/plugins/tenant-scope.plugin';
import { DEAD_LETTER_QUEUE_INDEXES } from '../../../../database/indexes/dead-letter-queue.indexes';

export type DeadLetterQueueDocument = HydratedDocument<DeadLetterQueue>;

/**
 * Its own collection (not a status enum on JobExecution) so an operator can
 * list/query/reprocess exhausted actions directly, without reconstructing
 * state from job history.
 */
@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'dead_letter_queue',
})
export class DeadLetterQueue {
  @Prop({ required: true })
  tenantId!: string;

  @Prop({ required: true })
  jobExecutionId!: string;

  @Prop({ required: true })
  actionAttemptId!: string;

  @Prop({ required: true })
  actionType!: string;

  @Prop({ type: Object, required: true })
  actionConfig!: Record<string, unknown>;

  @Prop({ type: Object, required: true })
  payload!: Record<string, unknown>;

  @Prop({ required: true })
  lastError!: string;

  @Prop({ required: true })
  attemptsMade!: number;

  @Prop({ required: true })
  correlationId!: string;

  createdAt!: Date;
}

export const DeadLetterQueueSchema =
  SchemaFactory.createForClass(DeadLetterQueue);
DeadLetterQueueSchema.plugin(tenantScopePlugin);
for (const [fields, options] of DEAD_LETTER_QUEUE_INDEXES) {
  DeadLetterQueueSchema.index(fields, options);
}
