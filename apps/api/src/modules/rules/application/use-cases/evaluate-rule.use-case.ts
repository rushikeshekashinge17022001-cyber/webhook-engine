import { Inject, Injectable } from '@nestjs/common';
import { RULE_REPOSITORY } from '../../domain/repositories/rule.repository.interface';
import type { IRuleRepository } from '../../domain/repositories/rule.repository.interface';
import { RULE_OPERATOR_REGISTRY } from '../../domain/registries/rule-operator-registry.port';
import type { IRuleOperatorRegistry } from '../../domain/registries/rule-operator-registry.port';
import { RuleConditionEvaluator } from '../../domain/services/rule-condition-evaluator.domain-service';
import { Rule } from '../../domain/entities/rule.entity';

/**
 * Loads active rules for (source, eventType) — the only DB-narrowable
 * fields, backed by the (tenantId, source, eventType, active) index — then
 * evaluates each candidate's conditions in memory via
 * RuleConditionEvaluator. Returns every rule that matched; dispatch-actions
 * use-case.ts creates one JobExecution per match.
 */
@Injectable()
export class EvaluateRuleUseCase {
  constructor(
    @Inject(RULE_REPOSITORY) private readonly ruleRepository: IRuleRepository,
    @Inject(RULE_OPERATOR_REGISTRY)
    private readonly operatorRegistry: IRuleOperatorRegistry,
  ) {}

  async execute(
    source: string,
    eventType: string,
    payload: Record<string, unknown>,
  ): Promise<Rule[]> {
    const candidates = await this.ruleRepository.findMany({
      source,
      eventType,
      active: true,
    });
    return candidates.filter((rule) =>
      RuleConditionEvaluator.matches(
        rule.conditions,
        payload,
        this.operatorRegistry,
      ),
    );
  }
}
