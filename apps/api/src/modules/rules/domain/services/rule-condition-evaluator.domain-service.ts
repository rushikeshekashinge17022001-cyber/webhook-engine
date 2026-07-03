import { RuleCondition } from '../entities/rule.entity';
import { IRuleOperatorRegistry } from '../registries/rule-operator-registry.port';

/**
 * Pure, no I/O: given a rule's conditions and the triggering event's
 * payload, decides whether the rule matches. AND semantics — every
 * condition must pass (a rule with zero conditions matches unconditionally
 * within its (source, eventType), which is intentional: "run this action
 * whenever this event type arrives" is a valid rule).
 */
export class RuleConditionEvaluator {
  static matches(
    conditions: RuleCondition[],
    payload: Record<string, unknown>,
    operatorRegistry: IRuleOperatorRegistry,
  ): boolean {
    return conditions.every((condition) => {
      const actualValue = RuleConditionEvaluator.resolvePath(
        payload,
        condition.field,
      );
      const strategy = operatorRegistry.get(condition.operator);
      return strategy.evaluate(actualValue, condition.value);
    });
  }

  /** Dot-path lookup ("customer.email") into the payload; missing segments resolve to undefined rather than throwing. */
  private static resolvePath(
    source: Record<string, unknown>,
    path: string,
  ): unknown {
    return path.split('.').reduce<unknown>((acc, key) => {
      if (
        acc !== null &&
        typeof acc === 'object' &&
        key in (acc as Record<string, unknown>)
      ) {
        return (acc as Record<string, unknown>)[key];
      }
      return undefined;
    }, source);
  }
}
