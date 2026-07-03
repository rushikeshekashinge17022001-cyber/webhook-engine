export interface RuleCondition {
  field: string;
  operator: string;
  value: unknown;
}

export interface RuleAction {
  type: string;
  config: Record<string, unknown>;
}

export interface RuleProps {
  id: string;
  tenantId: string;
  name: string;
  source: string;
  eventType: string;
  conditions: RuleCondition[];
  actions: RuleAction[];
  active: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export class Rule {
  readonly id: string;
  readonly tenantId: string;
  readonly name: string;
  readonly source: string;
  readonly eventType: string;
  readonly conditions: RuleCondition[];
  readonly actions: RuleAction[];
  readonly active: boolean;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(props: RuleProps) {
    this.id = props.id;
    this.tenantId = props.tenantId;
    this.name = props.name;
    this.source = props.source;
    this.eventType = props.eventType;
    this.conditions = props.conditions;
    this.actions = props.actions;
    this.active = props.active;
    this.version = props.version;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }
}
