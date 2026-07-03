import { IndexSpec } from './index-spec.type';

export const ACTION_ATTEMPT_INDEXES: IndexSpec[] = [
  // Every attempt belongs to exactly one JobExecution; the job detail view
  // loads all of a job's attempts (to show partial success) in one query.
  [{ jobExecutionId: 1 }, { name: 'job_execution_id' }],
];
