import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CommonModule } from '../../../common/common.module';
import { AuditModule } from '../../audit/audit.module';
import { JobsModule } from '../../jobs/interface/jobs.module';
import {
  DeadLetterQueue,
  DeadLetterQueueSchema,
} from '../infrastructure/schemas/dead-letter-queue.schema';
import { DeadLetterMongoRepository } from '../infrastructure/repositories/dead-letter.mongo-repository';
import { DEAD_LETTER_REPOSITORY } from '../domain/repositories/dead-letter.repository.interface';
import { ACTION_EXECUTOR_REGISTRY } from '../domain/registries/action-executor-registry.port';
import {
  ActionExecutorRegistry,
  ACTION_EXECUTOR_STRATEGIES,
} from '../infrastructure/executors/action-executor.registry';
import { NotifyExecutor } from '../infrastructure/executors/notify.executor';
import { CrmUpdateExecutor } from '../infrastructure/executors/crm-update.executor';
import { ExecuteActionUseCase } from '../application/use-cases/execute-action.use-case';
import { ReprocessDeadLetterUseCase } from '../application/use-cases/reprocess-dead-letter.use-case';
import { DeadLetterController } from './dead-letter.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: DeadLetterQueue.name, schema: DeadLetterQueueSchema },
    ]),
    CommonModule,
    AuditModule,
    // forwardRef: see jobs.module.ts's forwardRef(() => ActionsModule) for
    // why this mutual dependency is intentional, not accidental — this
    // module's DeadLetterController needs jobs' ACTION_ATTEMPT_REPOSITORY
    // and JOB_DISPATCHER to reprocess a dead-lettered action.
    forwardRef(() => JobsModule),
  ],
  controllers: [DeadLetterController],
  providers: [
    { provide: DEAD_LETTER_REPOSITORY, useClass: DeadLetterMongoRepository },
    NotifyExecutor,
    CrmUpdateExecutor,
    {
      provide: ACTION_EXECUTOR_STRATEGIES,
      useFactory: (notify: NotifyExecutor, crmUpdate: CrmUpdateExecutor) => [
        notify,
        crmUpdate,
      ],
      inject: [NotifyExecutor, CrmUpdateExecutor],
    },
    { provide: ACTION_EXECUTOR_REGISTRY, useClass: ActionExecutorRegistry },
    ExecuteActionUseCase,
    ReprocessDeadLetterUseCase,
  ],
  exports: [DEAD_LETTER_REPOSITORY, ExecuteActionUseCase],
})
export class ActionsModule {}
