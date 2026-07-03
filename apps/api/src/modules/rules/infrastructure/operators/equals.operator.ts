import { Injectable } from '@nestjs/common';
import { RuleOperatorStrategy } from '../../domain/strategies/rule-operator.strategy';

/**
 * Same-type values compare strictly; cross-type values (e.g. payload has a
 * number 550, the rule was authored with the string "550") fall back to a
 * string comparison rather than always failing — condition values come
 * from JSON round-trips (HTTP body, Mongo) where type intent is easy to
 * lose.
 */
@Injectable()
export class EqualsOperator implements RuleOperatorStrategy {
  readonly operator = 'equals';

  evaluate(actualValue: unknown, expectedValue: unknown): boolean {
    if (typeof actualValue === typeof expectedValue) {
      return actualValue === expectedValue;
    }
    return String(actualValue) === String(expectedValue);
  }
}
