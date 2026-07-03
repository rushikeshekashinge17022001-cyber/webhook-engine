import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { tenantScopePlugin } from '../../../../common/plugins/tenant-scope.plugin';
import { RULE_INDEXES } from '../../../../database/indexes/rule.indexes';
import { RuleAction, RuleCondition } from '../../domain/entities/rule.entity';

export type RuleDocument = HydratedDocument<Rule>;

@Schema({ timestamps: true, collection: 'rules' })
export class Rule {
  @Prop({ required: true })
  tenantId!: string;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  source!: string;

  @Prop({ required: true })
  eventType!: string;

  @Prop({ type: [Object], default: [] })
  conditions!: RuleCondition[];

  @Prop({ type: [Object], default: [] })
  actions!: RuleAction[];

  @Prop({ default: true })
  active!: boolean;

  /** Incremented on every update (rule.mongo-repository.ts) — never edited in place. */
  @Prop({ default: 1 })
  version!: number;

  createdAt!: Date;
  updatedAt!: Date;
}

export const RuleSchema = SchemaFactory.createForClass(Rule);
RuleSchema.plugin(tenantScopePlugin);
for (const [fields, options] of RULE_INDEXES) {
  RuleSchema.index(fields, options);
}
