import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { tenantScopePlugin } from '../../../../common/plugins/tenant-scope.plugin';

export type JobReplayDocument = HydratedDocument<JobReplay>;

/** No dedicated index file requested for JobReplay beyond the default _id; lookups go through jobExecutionId, which is small-cardinality enough per tenant not to need one for a take-home's data volume. */
@Schema({
  timestamps: { createdAt: 'triggeredAt', updatedAt: false },
  collection: 'job_replays',
})
export class JobReplay {
  @Prop({ required: true })
  tenantId!: string;

  @Prop({ required: true, index: true })
  jobExecutionId!: string;

  @Prop({ required: true })
  triggeredBy!: string;

  @Prop({ required: true })
  correlationId!: string;

  @Prop({ type: [String], default: [] })
  resultingActionAttemptIds!: string[];

  triggeredAt!: Date;
}

export const JobReplaySchema = SchemaFactory.createForClass(JobReplay);
JobReplaySchema.plugin(tenantScopePlugin);
