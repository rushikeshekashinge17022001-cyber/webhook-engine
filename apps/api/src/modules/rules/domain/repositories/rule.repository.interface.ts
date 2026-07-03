import { Rule, RuleAction, RuleCondition } from '../entities/rule.entity';

export const RULE_REPOSITORY = Symbol('RULE_REPOSITORY');

export interface NewRule {
  tenantId: string;
  name: string;
  source: string;
  eventType: string;
  conditions: RuleCondition[];
  actions: RuleAction[];
}

export interface RuleFilter {
  source?: string;
  eventType?: string;
  active?: boolean;
}

export interface RulePatch {
  name?: string;
  conditions?: RuleCondition[];
  actions?: RuleAction[];
  active?: boolean;
}

export interface IRuleRepository {
  create(rule: NewRule): Promise<Rule>;
  findById(id: string): Promise<Rule | null>;
  /** Tenant scoping is automatic via tenantScopePlugin; filter narrows within the current tenant only. */
  findMany(filter?: RuleFilter): Promise<Rule[]>;
  /** Increments version internally — every update produces a new version, never an in-place edit of the same version. */
  update(id: string, patch: RulePatch): Promise<Rule>;
}
