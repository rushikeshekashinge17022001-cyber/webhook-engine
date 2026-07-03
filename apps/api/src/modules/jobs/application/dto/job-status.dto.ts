import { IsOptional, IsString } from 'class-validator';
import { ActionAttemptStatus } from '../../domain/entities/action-attempt.entity';
import { JobExecutionStatus } from '../../domain/entities/job-execution.entity';

export interface ActionAttemptStatusDto {
  id: string;
  actionType: string;
  status: ActionAttemptStatus;
  attemptNumber: number;
  error?: string;
}

export interface JobStatusDto {
  id: string;
  tenantId: string;
  webhookEventId: string;
  ruleId: string;
  correlationId: string;
  status: JobExecutionStatus;
  actions: ActionAttemptStatusDto[];
  createdAt: Date;
  updatedAt: Date;
}

export class ReplayJobDto {
  /** "Login as tenant X" stub per the brief — no operator identity system, so this is free text. */
  @IsOptional()
  @IsString()
  triggeredBy?: string;
}
