import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CommonModule } from '../../../common/common.module';
import { AuditModule } from '../../audit/audit.module';
import { Rule, RuleSchema } from '../infrastructure/schemas/rule.schema';
import { RuleMongoRepository } from '../infrastructure/repositories/rule.mongo-repository';
import { RULE_REPOSITORY } from '../domain/repositories/rule.repository.interface';
import { RULE_OPERATOR_REGISTRY } from '../domain/registries/rule-operator-registry.port';
import {
  RuleOperatorRegistry,
  RULE_OPERATOR_STRATEGIES,
} from '../infrastructure/operators/operator.registry';
import { EqualsOperator } from '../infrastructure/operators/equals.operator';
import { GreaterThanOperator } from '../infrastructure/operators/greater-than.operator';
import { ContainsOperator } from '../infrastructure/operators/contains.operator';
import { CreateRuleUseCase } from '../application/use-cases/create-rule.use-case';
import { UpdateRuleUseCase } from '../application/use-cases/update-rule.use-case';
import { EvaluateRuleUseCase } from '../application/use-cases/evaluate-rule.use-case';
import { RulesController } from './rules.controller';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Rule.name, schema: RuleSchema }]),
    CommonModule,
    AuditModule,
  ],
  controllers: [RulesController],
  providers: [
    { provide: RULE_REPOSITORY, useClass: RuleMongoRepository },
    EqualsOperator,
    GreaterThanOperator,
    ContainsOperator,
    {
      provide: RULE_OPERATOR_STRATEGIES,
      useFactory: (
        equals: EqualsOperator,
        greaterThan: GreaterThanOperator,
        contains: ContainsOperator,
      ) => [equals, greaterThan, contains],
      inject: [EqualsOperator, GreaterThanOperator, ContainsOperator],
    },
    { provide: RULE_OPERATOR_REGISTRY, useClass: RuleOperatorRegistry },
    CreateRuleUseCase,
    UpdateRuleUseCase,
    EvaluateRuleUseCase,
  ],
  exports: [RULE_REPOSITORY, EvaluateRuleUseCase],
})
export class RulesModule {}
