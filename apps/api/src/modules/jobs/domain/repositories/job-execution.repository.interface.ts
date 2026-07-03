import {
  JobExecution,
  JobExecutionStatus,
} from '../entities/job-execution.entity';

export const JOB_EXECUTION_REPOSITORY = Symbol('JOB_EXECUTION_REPOSITORY');

export interface NewJobExecution {
  tenantId: string;
  webhookEventId: string;
  ruleId: string;
  ruleVersion: number;
  correlationId: string;
  actionCount: number;
}

export interface JobExecutionFilter {
  status?: JobExecutionStatus;
}

export interface IJobExecutionRepository {
  create(job: NewJobExecution): Promise<JobExecution>;
  findById(id: string): Promise<JobExecution | null>;
  findMany(filter?: JobExecutionFilter): Promise<JobExecution[]>;
  findByWebhookEventId(webhookEventId: string): Promise<JobExecution[]>;
  updateStatus(id: string, status: JobExecutionStatus): Promise<JobExecution>;
}
