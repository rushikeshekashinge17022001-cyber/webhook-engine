import { Inject, Injectable } from '@nestjs/common';
import { RULE_REPOSITORY } from '../../domain/repositories/rule.repository.interface';
import type { IRuleRepository } from '../../domain/repositories/rule.repository.interface';
import { Rule } from '../../domain/entities/rule.entity';
import { AuditService } from '../../../audit/audit.service';
import { CreateRuleDto } from '../dto/rule.dto';

@Injectable()
export class CreateRuleUseCase {
  constructor(
    @Inject(RULE_REPOSITORY) private readonly ruleRepository: IRuleRepository,
    private readonly auditService: AuditService,
  ) {}

  async execute(tenantId: string, dto: CreateRuleDto): Promise<Rule> {
    const rule = await this.ruleRepository.create({
      tenantId,
      name: dto.name,
      source: dto.source,
      eventType: dto.eventType,
      conditions: dto.conditions,
      actions: dto.actions,
    });

    await this.auditService.record({
      tenantId,
      action: 'rule.created',
      entityType: 'Rule',
      entityId: rule.id,
      metadata: {
        name: rule.name,
        source: rule.source,
        eventType: rule.eventType,
      },
    });

    return rule;
  }
}
