import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ActionExecutorStrategy } from '../../domain/strategies/action-executor.strategy';
import { IActionExecutorRegistry } from '../../domain/registries/action-executor-registry.port';

export const ACTION_EXECUTOR_STRATEGIES = Symbol('ACTION_EXECUTOR_STRATEGIES');

/**
 * Collects every ActionExecutorStrategy behind one lookup, keyed by its own
 * `actionType`. NestJS has no Angular-style `multi: true` provider, so the
 * ACTION_EXECUTOR_STRATEGIES array is populated by a useFactory in
 * actions.module.ts that lists each executor explicitly — adding an action
 * type means adding one new class implementing ActionExecutorStrategy plus
 * one line in that factory. This class and everything that consumes it
 * (execute-action.use-case.ts, action.processor.ts) never change.
 */
@Injectable()
export class ActionExecutorRegistry implements IActionExecutorRegistry {
  private readonly executorsByType = new Map<string, ActionExecutorStrategy>();

  constructor(
    @Inject(ACTION_EXECUTOR_STRATEGIES) executors: ActionExecutorStrategy[],
  ) {
    for (const executor of executors) {
      this.executorsByType.set(executor.actionType, executor);
    }
  }

  get(actionType: string): ActionExecutorStrategy {
    const executor = this.executorsByType.get(actionType);
    if (!executor) {
      throw new NotFoundException(
        `No action executor registered for "${actionType}"`,
      );
    }
    return executor;
  }
}
