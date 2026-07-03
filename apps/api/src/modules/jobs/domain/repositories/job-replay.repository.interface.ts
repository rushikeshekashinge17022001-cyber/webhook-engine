import { JobReplay } from '../entities/job-replay.entity';

export const JOB_REPLAY_REPOSITORY = Symbol('JOB_REPLAY_REPOSITORY');

export interface NewJobReplay {
  tenantId: string;
  jobExecutionId: string;
  triggeredBy: string;
  correlationId: string;
  resultingActionAttemptIds: string[];
}

export interface IJobReplayRepository {
  create(replay: NewJobReplay): Promise<JobReplay>;
  findByJobExecutionId(jobExecutionId: string): Promise<JobReplay[]>;
}
