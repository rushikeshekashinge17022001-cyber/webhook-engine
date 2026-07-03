import { RuleOperatorStrategy } from '../strategies/rule-operator.strategy';

export const RULE_OPERATOR_REGISTRY = Symbol('RULE_OPERATOR_REGISTRY');

/**
 * Port the application layer depends on instead of the concrete registry —
 * implemented by RuleOperatorRegistry (infrastructure/operators), which
 * collects every RuleOperatorStrategy behind this one lookup. Keeps
 * evaluate-rule.use-case.ts free of infrastructure imports.
 */
export interface IRuleOperatorRegistry {
  get(operator: string): RuleOperatorStrategy;
}
