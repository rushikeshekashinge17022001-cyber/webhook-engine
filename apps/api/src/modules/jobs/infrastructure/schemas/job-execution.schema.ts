import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { tenantScopePlugin } from '../../../../common/plugins/tenant-scope.plugin';
import { JOB_EXECUTION_INDEXES } from '../../../../database/indexes/job-execution.indexes';
import type { JobExecutionStatus } from '../../domain/entities/job-execution.entity';

export type JobExecutionDocument = HydratedDocument<JobExecution>;

@Schema({ timestamps: true, collection: 'job_executions' })
export class JobExecution {
  @Prop({ required: true })
  tenantId!: string;

  @Prop({ required: true })
  webhookEventId!: string;

  @Prop({ required: true })
  ruleId!: string;

  @Prop({ required: true })
  ruleVersion!: number;

  @Prop({ required: true })
  correlationId!: string;

  @Prop({ type: String, required: true, default: 'pending' })
  status!: JobExecutionStatus;

  @Prop({ required: true })
  actionCount!: number;

  createdAt!: Date;
  updatedAt!: Date;
}

export const JobExecutionSchema = SchemaFactory.createForClass(JobExecution);
JobExecutionSchema.plugin(tenantScopePlugin);
for (const [fields, options] of JOB_EXECUTION_INDEXES) {
  JobExecutionSchema.index(fields, options);
}
