import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  IDeadLetterRepository,
  NewDeadLetterEntry,
} from '../../domain/repositories/dead-letter.repository.interface';
import { DeadLetterEntry as DeadLetterEntryEntity } from '../../domain/entities/dead-letter-entry.entity';
import {
  DeadLetterQueue,
  DeadLetterQueueDocument,
} from '../schemas/dead-letter-queue.schema';

@Injectable()
export class DeadLetterMongoRepository implements IDeadLetterRepository {
  constructor(
    @InjectModel(DeadLetterQueue.name)
    private readonly deadLetterModel: Model<DeadLetterQueueDocument>,
  ) {}

  async create(entry: NewDeadLetterEntry): Promise<DeadLetterEntryEntity> {
    const doc = await this.deadLetterModel.create(entry);
    return this.toDomain(doc);
  }

  async findById(id: string): Promise<DeadLetterEntryEntity | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await this.deadLetterModel.findById(id).exec();
    return doc ? this.toDomain(doc) : null;
  }

  async findMany(): Promise<DeadLetterEntryEntity[]> {
    const docs = await this.deadLetterModel
      .find()
      .sort({ createdAt: -1 })
      .exec();
    return docs.map((doc) => this.toDomain(doc));
  }

  private toDomain(doc: DeadLetterQueueDocument): DeadLetterEntryEntity {
    return new DeadLetterEntryEntity({
      id: doc.id,
      tenantId: doc.tenantId,
      jobExecutionId: doc.jobExecutionId,
      actionAttemptId: doc.actionAttemptId,
      actionType: doc.actionType,
      actionConfig: doc.actionConfig,
      payload: doc.payload,
      lastError: doc.lastError,
      attemptsMade: doc.attemptsMade,
      correlationId: doc.correlationId,
      createdAt: doc.createdAt,
    });
  }
}
