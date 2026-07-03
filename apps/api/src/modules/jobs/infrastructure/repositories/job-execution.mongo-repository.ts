import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  IJobExecutionRepository,
  JobExecutionFilter,
  NewJobExecution,
} from '../../domain/repositories/job-execution.repository.interface';
import {
  JobExecution as JobExecutionEntity,
  JobExecutionStatus,
} from '../../domain/entities/job-execution.entity';
import {
  JobExecution,
  JobExecutionDocument,
} from '../schemas/job-execution.schema';

@Injectable()
export class JobExecutionMongoRepository implements IJobExecutionRepository {
  constructor(
    @InjectModel(JobExecution.name)
    private readonly jobExecutionModel: Model<JobExecutionDocument>,
  ) {}

  async create(job: NewJobExecution): Promise<JobExecutionEntity> {
    const doc = await this.jobExecutionModel.create({
      ...job,
      status: 'pending',
    });
    return this.toDomain(doc);
  }

  async findById(id: string): Promise<JobExecutionEntity | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await this.jobExecutionModel.findById(id).exec();
    return doc ? this.toDomain(doc) : null;
  }

  async findMany(
    filter: JobExecutionFilter = {},
  ): Promise<JobExecutionEntity[]> {
    const docs = await this.jobExecutionModel
      .find(filter)
      .sort({ createdAt: -1 })
      .exec();
    return docs.map((doc) => this.toDomain(doc));
  }

  async findByWebhookEventId(
    webhookEventId: string,
  ): Promise<JobExecutionEntity[]> {
    const docs = await this.jobExecutionModel.find({ webhookEventId }).exec();
    return docs.map((doc) => this.toDomain(doc));
  }

  async updateStatus(
    id: string,
    status: JobExecutionStatus,
  ): Promise<JobExecutionEntity> {
    const doc = await this.jobExecutionModel
      .findByIdAndUpdate(id, { $set: { status } }, { new: true })
      .exec();
    if (!doc) {
      throw new NotFoundException(`JobExecution ${id} not found`);
    }
    return this.toDomain(doc);
  }

  private toDomain(doc: JobExecutionDocument): JobExecutionEntity {
    return new JobExecutionEntity({
      id: doc.id,
      tenantId: doc.tenantId,
      webhookEventId: doc.webhookEventId,
      ruleId: doc.ruleId,
      ruleVersion: doc.ruleVersion,
      correlationId: doc.correlationId,
      status: doc.status,
      actionCount: doc.actionCount,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
  }
}
