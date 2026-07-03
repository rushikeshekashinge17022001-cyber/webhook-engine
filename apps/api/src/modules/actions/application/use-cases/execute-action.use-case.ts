import { Inject, Injectable } from '@nestjs/common';
import { ActionExecutionResult } from '../../domain/strategies/action-executor.strategy';
import { ACTION_EXECUTOR_REGISTRY } from '../../domain/registries/action-executor-registry.port';
import type { IActionExecutorRegistry } from '../../domain/registries/action-executor-registry.port';

/** Called by action.processor.ts; the result feeds RecordActionResultUseCase. */
@Injectable()
export class ExecuteActionUseCase {
  constructor(
    @Inject(ACTION_EXECUTOR_REGISTRY)
    private readonly executorRegistry: IActionExecutorRegistry,
  ) {}

  async execute(
    actionType: string,
    config: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<ActionExecutionResult> {
    const executor = this.executorRegistry.get(actionType);
    return executor.execute(config, payload);
  }
}
