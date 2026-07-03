import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { CurrentTenant } from '../../../common/decorators/current-tenant.decorator';
import { CreateRuleUseCase } from '../application/use-cases/create-rule.use-case';
import { UpdateRuleUseCase } from '../application/use-cases/update-rule.use-case';
import { RULE_REPOSITORY } from '../domain/repositories/rule.repository.interface';
import type {
  IRuleRepository,
  RuleFilter,
} from '../domain/repositories/rule.repository.interface';
import { CreateRuleDto, UpdateRuleDto } from '../application/dto/rule.dto';

/**
 * The two GET routes call the repository directly rather than through a
 * dedicated use-case — they're a plain pass-through read with no business
 * logic, and rules is otherwise fully layered (create/update do go through
 * use-cases, since those have real work to do: audit logging, version
 * increment).
 */
@Controller('rules')
@UseGuards(TenantGuard)
export class RulesController {
  constructor(
    private readonly createRuleUseCase: CreateRuleUseCase,
    private readonly updateRuleUseCase: UpdateRuleUseCase,
    @Inject(RULE_REPOSITORY) private readonly ruleRepository: IRuleRepository,
  ) {}

  @Post()
  create(@CurrentTenant() tenantId: string, @Body() dto: CreateRuleDto) {
    return this.createRuleUseCase.execute(tenantId, dto);
  }

  @Get()
  findAll(
    @Query('source') source?: string,
    @Query('eventType') eventType?: string,
    @Query('active') active?: string,
  ) {
    // Only set keys that were actually provided — a key present with an
    // `undefined` value (e.g. `{ source: undefined }`) is not the same as
    // an absent key once it reaches the Mongo driver, and can silently
    // fail to match documents that do have a value for that field.
    const filter: RuleFilter = {};
    if (source !== undefined) filter.source = source;
    if (eventType !== undefined) filter.eventType = eventType;
    if (active !== undefined) filter.active = active === 'true';
    return this.ruleRepository.findMany(filter);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    const rule = await this.ruleRepository.findById(id);
    if (!rule) {
      throw new NotFoundException(`Rule ${id} not found`);
    }
    return rule;
  }

  @Patch(':id')
  update(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateRuleDto,
  ) {
    return this.updateRuleUseCase.execute(tenantId, id, dto);
  }
}
