import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { DEAD_LETTER_REPOSITORY } from '../domain/repositories/dead-letter.repository.interface';
import type { IDeadLetterRepository } from '../domain/repositories/dead-letter.repository.interface';
import { ReprocessDeadLetterUseCase } from '../application/use-cases/reprocess-dead-letter.use-case';

class ReprocessDeadLetterDto {
  /** "Login as tenant X" stub per the brief — no operator identity system, so this is free text. */
  @IsOptional()
  @IsString()
  triggeredBy?: string;
}

/** Ops-facing: list exhausted actions and retry one, independent of the tenant dashboard. */
@Controller('dead-letter')
@UseGuards(TenantGuard)
export class DeadLetterController {
  constructor(
    @Inject(DEAD_LETTER_REPOSITORY)
    private readonly deadLetterRepository: IDeadLetterRepository,
    private readonly reprocessDeadLetterUseCase: ReprocessDeadLetterUseCase,
  ) {}

  @Get()
  findAll() {
    return this.deadLetterRepository.findMany();
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    const entry = await this.deadLetterRepository.findById(id);
    if (!entry) {
      throw new NotFoundException(`DeadLetterQueue entry ${id} not found`);
    }
    return entry;
  }

  @Post(':id/reprocess')
  reprocess(@Param('id') id: string, @Body() dto: ReprocessDeadLetterDto) {
    return this.reprocessDeadLetterUseCase.execute(
      id,
      dto.triggeredBy ?? 'operator',
    );
  }
}
