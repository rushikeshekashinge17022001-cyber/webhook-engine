import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { tenantScopePlugin } from '../../../../common/plugins/tenant-scope.plugin';
import { ACTION_ATTEMPT_INDEXES } from '../../../../database/indexes/action-attempt.indexes';
import type { ActionAttemptStatus } from '../../domain/entities/action-attempt.entity';

export type ActionAttemptDocument = HydratedDocument<ActionAttempt>;

@Schema({ timestamps: true, collection: 'action_attempts' })
export class ActionAttempt {
  @Prop({ required: true })
  tenantId!: string;

  @Prop({ required: true })
  jobExecutionId!: string;

  @Prop({ required: true })
  actionType!: string;

  @Prop({ type: Object, required: true })
  actionConfig!: Record<string, unknown>;

  @Prop({ type: String, required: true, default: 'pending' })
  status!: ActionAttemptStatus;

  @Prop({ required: true, default: 1 })
  attemptNumber!: number;

  @Prop({ required: true })
  correlationId!: string;

  @Prop()
  error?: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const ActionAttemptSchema = SchemaFactory.createForClass(ActionAttempt);
ActionAttemptSchema.plugin(tenantScopePlugin);
for (const [fields, options] of ACTION_ATTEMPT_INDEXES) {
  ActionAttemptSchema.index(fields, options);
}
