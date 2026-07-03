import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { JOB_EXECUTION_REPOSITORY } from '../domain/repositories/job-execution.repository.interface';
import type { IJobExecutionRepository } from '../domain/repositories/job-execution.repository.interface';
import { ACTION_ATTEMPT_REPOSITORY } from '../domain/repositories/action-attempt.repository.interface';
import type { IActionAttemptRepository } from '../domain/repositories/action-attempt.repository.interface';
import { JOB_REPLAY_REPOSITORY } from '../domain/repositories/job-replay.repository.interface';
import type { IJobReplayRepository } from '../domain/repositories/job-replay.repository.interface';
import { JobExecution } from '../domain/entities/job-execution.entity';
import type { JobExecutionStatus } from '../domain/entities/job-execution.entity';
import { ActionAttempt } from '../domain/entities/action-attempt.entity';
import { ReplayJobUseCase } from '../application/use-cases/replay-job.use-case';
import { ReplayJobDto, JobStatusDto } from '../application/dto/job-status.dto';

/**
 * Read routes call the repositories directly (plain pass-through reads,
 * same reasoning as rules.controller.ts's GETs) — only replay has real
 * business logic, so only replay goes through a use-case.
 */
@Controller('jobs')
@UseGuards(TenantGuard)
export class JobsController {
  constructor(
    @Inject(JOB_EXECUTION_REPOSITORY)
    private readonly jobExecutionRepository: IJobExecutionRepository,
    @Inject(ACTION_ATTEMPT_REPOSITORY)
    private readonly actionAttemptRepository: IActionAttemptRepository,
    @Inject(JOB_REPLAY_REPOSITORY)
    private readonly jobReplayRepository: IJobReplayRepository,
    private readonly replayJobUseCase: ReplayJobUseCase,
  ) {}

  @Get()
  async findAll(@Query('status') status?: JobExecutionStatus) {
    return this.jobExecutionRepository.findMany(
      status ? { status } : undefined,
    );
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<JobStatusDto> {
    const job = await this.getJobOrThrow(id);
    const attempts =
      await this.actionAttemptRepository.findByJobExecutionId(id);
    return this.toStatusDto(job, attempts);
  }

  @Get(':id/replays')
  async findReplays(@Param('id') id: string) {
    await this.getJobOrThrow(id);
    return this.jobReplayRepository.findByJobExecutionId(id);
  }

  @Post(':id/replay')
  replay(@Param('id') id: string, @Body() dto: ReplayJobDto) {
    return this.replayJobUseCase.execute(id, dto.triggeredBy ?? 'operator');
  }

  private async getJobOrThrow(id: string): Promise<JobExecution> {
    const job = await this.jobExecutionRepository.findById(id);
    if (!job) {
      throw new NotFoundException(`JobExecution ${id} not found`);
    }
    return job;
  }

  private toStatusDto(
    job: JobExecution,
    attempts: ActionAttempt[],
  ): JobStatusDto {
    return {
      id: job.id,
      tenantId: job.tenantId,
      webhookEventId: job.webhookEventId,
      ruleId: job.ruleId,
      correlationId: job.correlationId,
      status: job.status,
      actions: attempts.map((attempt) => ({
        id: attempt.id,
        actionType: attempt.actionType,
        status: attempt.status,
        attemptNumber: attempt.attemptNumber,
        error: attempt.error,
      })),
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }
}
