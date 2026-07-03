import { Injectable } from '@nestjs/common';
import { RuleOperatorStrategy } from '../../domain/strategies/rule-operator.strategy';

@Injectable()
export class GreaterThanOperator implements RuleOperatorStrategy {
  readonly operator = 'greaterThan';

  evaluate(actualValue: unknown, expectedValue: unknown): boolean {
    const actual = Number(actualValue);
    const expected = Number(expectedValue);
    if (Number.isNaN(actual) || Number.isNaN(expected)) {
      return false;
    }
    return actual > expected;
  }
}
