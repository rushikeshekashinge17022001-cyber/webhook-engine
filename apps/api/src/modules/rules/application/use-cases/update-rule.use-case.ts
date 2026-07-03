import { Inject, Injectable } from '@nestjs/common';
import { RULE_REPOSITORY } from '../../domain/repositories/rule.repository.interface';
import type { IRuleRepository } from '../../domain/repositories/rule.repository.interface';
import { Rule } from '../../domain/entities/rule.entity';
import { AuditService } from '../../../audit/audit.service';
import { UpdateRuleDto } from '../dto/rule.dto';

@Injectable()
export class UpdateRuleUseCase {
  constructor(
    @Inject(RULE_REPOSITORY) private readonly ruleRepository: IRuleRepository,
    private readonly auditService: AuditService,
  ) {}

  async execute(
    tenantId: string,
    ruleId: string,
    dto: UpdateRuleDto,
  ): Promise<Rule> {
    const rule = await this.ruleRepository.update(ruleId, {
      name: dto.name,
      conditions: dto.conditions,
      actions: dto.actions,
      active: dto.active,
    });

    await this.auditService.record({
      tenantId,
      action: 'rule.updated',
      entityType: 'Rule',
      entityId: rule.id,
      metadata: { version: rule.version },
    });

    return rule;
  }
}
