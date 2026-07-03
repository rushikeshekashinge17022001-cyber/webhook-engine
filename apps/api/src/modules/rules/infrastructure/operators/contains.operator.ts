import { Injectable } from '@nestjs/common';
import { RuleOperatorStrategy } from '../../domain/strategies/rule-operator.strategy';

@Injectable()
export class ContainsOperator implements RuleOperatorStrategy {
  readonly operator = 'contains';

  evaluate(actualValue: unknown, expectedValue: unknown): boolean {
    if (Array.isArray(actualValue)) {
      return actualValue.some((item) => String(item) === String(expectedValue));
    }
    if (typeof actualValue === 'string') {
      return actualValue.includes(String(expectedValue));
    }
    return false;
  }
}
