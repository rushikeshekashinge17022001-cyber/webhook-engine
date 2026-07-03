import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { CommonModule } from '../../../common/common.module';
import { AuditModule } from '../../audit/audit.module';
import { IngestionModule } from '../../ingestion/interface/ingestion.module';
import { RulesModule } from '../../rules/interface/rules.module';
import { ActionsModule } from '../../actions/interface/actions.module';
import {
  JobExecution,
  JobExecutionSchema,
} from '../infrastructure/schemas/job-execution.schema';
import {
  ActionAttempt,
  ActionAttemptSchema,
} from '../infrastructure/schemas/action-attempt.schema';
import {
  JobReplay,
  JobReplaySchema,
} from '../infrastructure/schemas/job-replay.schema';
import { JobExecutionMongoRepository } from '../infrastructure/repositories/job-execution.mongo-repository';
import { ActionAttemptMongoRepository } from '../infrastructure/repositories/action-attempt.mongo-repository';
import { JobReplayMongoRepository } from '../infrastructure/repositories/job-replay.mongo-repository';
import { JOB_EXECUTION_REPOSITORY } from '../domain/repositories/job-execution.repository.interface';
import { ACTION_ATTEMPT_REPOSITORY } from '../domain/repositories/action-attempt.repository.interface';
import { JOB_REPLAY_REPOSITORY } from '../domain/repositories/job-replay.repository.interface';
import { JOB_DISPATCHER } from '../domain/ports/job-dispatcher.port';
import { JobFlowProducerService } from '../infrastructure/queues/job.flow-producer';
import {
  JOB_QUEUE_NAME,
  ACTION_QUEUE_NAME,
  JOB_FLOW_NAME,
} from '../infrastructure/queues/queue.constants';
import { JobProcessor } from '../infrastructure/processors/job.processor';
import { ActionProcessor } from '../infrastructure/processors/action.processor';
import { DispatchActionsUseCase } from '../application/use-cases/dispatch-actions.use-case';
import { RecordActionResultUseCase } from '../application/use-cases/record-action-result.use-case';
import { FinalizeJobExecutionUseCase } from '../application/use-cases/finalize-job-execution.use-case';
import { ReplayJobUseCase } from '../application/use-cases/replay-job.use-case';
import { JobsController } from './jobs.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: JobExecution.name, schema: JobExecutionSchema },
      { name: ActionAttempt.name, schema: ActionAttemptSchema },
      { name: JobReplay.name, schema: JobReplaySchema },
    ]),
    BullModule.registerQueue(
      { name: JOB_QUEUE_NAME },
      { name: ACTION_QUEUE_NAME },
    ),
    BullModule.registerFlowProducer({ name: JOB_FLOW_NAME }),
    CommonModule,
    AuditModule,
    // JobProcessor needs WEBHOOK_EVENT_REPOSITORY (IngestionModule),
    // EvaluateRuleUseCase (RulesModule); ActionProcessor needs
    // ExecuteActionUseCase + DEAD_LETTER_REPOSITORY (ActionsModule).
    IngestionModule,
    RulesModule,
    // forwardRef: ActionsModule's DeadLetterController needs
    // ACTION_ATTEMPT_REPOSITORY + JOB_DISPATCHER (this module, for
    // reprocessing) while this module needs ActionsModule's executor
    // registry + DLQ repository (for ActionProcessor) — a genuine mutual
    // dependency between two feature modules, which is exactly what
    // forwardRef exists for.
    forwardRef(() => ActionsModule),
  ],
  controllers: [JobsController],
  providers: [
    {
      provide: JOB_EXECUTION_REPOSITORY,
      useClass: JobExecutionMongoRepository,
    },
    {
      provide: ACTION_ATTEMPT_REPOSITORY,
      useClass: ActionAttemptMongoRepository,
    },
    { provide: JOB_REPLAY_REPOSITORY, useClass: JobReplayMongoRepository },
    { provide: JOB_DISPATCHER, useClass: JobFlowProducerService },
    JobProcessor,
    ActionProcessor,
    DispatchActionsUseCase,
    RecordActionResultUseCase,
    FinalizeJobExecutionUseCase,
    ReplayJobUseCase,
  ],
  exports: [
    JOB_EXECUTION_REPOSITORY,
    ACTION_ATTEMPT_REPOSITORY,
    JOB_DISPATCHER,
    DispatchActionsUseCase,
  ],
})
export class JobsModule {}
