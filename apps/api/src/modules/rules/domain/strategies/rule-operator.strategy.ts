/**
 * One implementation per comparison operator ('equals', 'greaterThan',
 * 'contains', ...). Registered into RuleOperatorRegistry via a NestJS
 * multi-provider token (infrastructure/operators/operator.registry.ts).
 * Adding an operator means adding one new class implementing this interface
 * plus one registration line — EvaluateRuleUseCase never changes.
 * Implemented in Phase 4.
 */
export interface RuleOperatorStrategy {
  readonly operator: string;
  evaluate(actualValue: unknown, expectedValue: unknown): boolean;
}
