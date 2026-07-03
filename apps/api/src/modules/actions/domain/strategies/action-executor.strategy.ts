export interface ActionExecutionResult {
  success: boolean;
  output?: Record<string, unknown>;
  error?: string;
}

/**
 * One implementation per action type ('notify', 'crmUpdate', ...).
 * Registered into ActionExecutorRegistry via a NestJS multi-provider token
 * (infrastructure/executors/action-executor.registry.ts). Adding an action
 * type means adding one new class implementing this interface plus one
 * registration line — ExecuteActionUseCase and action.processor.ts never
 * change. Implemented in Phase 5.
 */
export interface ActionExecutorStrategy {
  readonly actionType: string;
  execute(
    config: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<ActionExecutionResult>;
}
