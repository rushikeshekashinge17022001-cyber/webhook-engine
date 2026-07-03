import { ActionExecutorStrategy } from '../strategies/action-executor.strategy';

export const ACTION_EXECUTOR_REGISTRY = Symbol('ACTION_EXECUTOR_REGISTRY');

/**
 * Port the application layer depends on instead of the concrete registry —
 * implemented by ActionExecutorRegistry (infrastructure/executors), which
 * collects every ActionExecutorStrategy behind this one lookup. Keeps
 * execute-action.use-case.ts free of infrastructure imports.
 */
export interface IActionExecutorRegistry {
  get(actionType: string): ActionExecutorStrategy;
}
