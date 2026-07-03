import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { RuleOperatorStrategy } from '../../domain/strategies/rule-operator.strategy';
import { IRuleOperatorRegistry } from '../../domain/registries/rule-operator-registry.port';

export const RULE_OPERATOR_STRATEGIES = Symbol('RULE_OPERATOR_STRATEGIES');

/**
 * Collects every RuleOperatorStrategy behind one lookup, keyed by its own
 * `operator` name. NestJS has no Angular-style `multi: true` provider, so
 * the RULE_OPERATOR_STRATEGIES array is populated by a useFactory in
 * rules.module.ts that lists each operator explicitly — adding an operator
 * means adding one new class implementing RuleOperatorStrategy plus one
 * line in that factory. This class and everything that consumes it
 * (RuleConditionEvaluator, evaluate-rule.use-case.ts) never change.
 */
@Injectable()
export class RuleOperatorRegistry implements IRuleOperatorRegistry {
  private readonly strategiesByOperator = new Map<
    string,
    RuleOperatorStrategy
  >();

  constructor(
    @Inject(RULE_OPERATOR_STRATEGIES) strategies: RuleOperatorStrategy[],
  ) {
    for (const strategy of strategies) {
      this.strategiesByOperator.set(strategy.operator, strategy);
    }
  }

  get(operator: string): RuleOperatorStrategy {
    const strategy = this.strategiesByOperator.get(operator);
    if (!strategy) {
      throw new NotFoundException(
        `No rule operator registered for "${operator}"`,
      );
    }
    return strategy;
  }
}
