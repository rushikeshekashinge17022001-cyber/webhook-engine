import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  IActionAttemptRepository,
  NewActionAttempt,
} from '../../domain/repositories/action-attempt.repository.interface';
import {
  ActionAttempt as ActionAttemptEntity,
  ActionAttemptStatus,
} from '../../domain/entities/action-attempt.entity';
import {
  ActionAttempt,
  ActionAttemptDocument,
} from '../schemas/action-attempt.schema';

@Injectable()
export class ActionAttemptMongoRepository implements IActionAttemptRepository {
  constructor(
    @InjectModel(ActionAttempt.name)
    private readonly actionAttemptModel: Model<ActionAttemptDocument>,
  ) {}

  async create(attempt: NewActionAttempt): Promise<ActionAttemptEntity> {
    const doc = await this.actionAttemptModel.create({
      ...attempt,
      status: 'pending',
    });
    return this.toDomain(doc);
  }

  async findById(id: string): Promise<ActionAttemptEntity | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await this.actionAttemptModel.findById(id).exec();
    return doc ? this.toDomain(doc) : null;
  }

  async findByJobExecutionId(
    jobExecutionId: string,
  ): Promise<ActionAttemptEntity[]> {
    const docs = await this.actionAttemptModel.find({ jobExecutionId }).exec();
    return docs.map((doc) => this.toDomain(doc));
  }

  async updateStatus(
    id: string,
    status: ActionAttemptStatus,
    error?: string,
  ): Promise<ActionAttemptEntity> {
    const doc = await this.actionAttemptModel
      .findByIdAndUpdate(id, { $set: { status, error } }, { new: true })
      .exec();
    if (!doc) {
      throw new NotFoundException(`ActionAttempt ${id} not found`);
    }
    return this.toDomain(doc);
  }

  private toDomain(doc: ActionAttemptDocument): ActionAttemptEntity {
    return new ActionAttemptEntity({
      id: doc.id,
      tenantId: doc.tenantId,
      jobExecutionId: doc.jobExecutionId,
      actionType: doc.actionType,
      actionConfig: doc.actionConfig,
      status: doc.status,
      attemptNumber: doc.attemptNumber,
      correlationId: doc.correlationId,
      error: doc.error,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
  }
}
