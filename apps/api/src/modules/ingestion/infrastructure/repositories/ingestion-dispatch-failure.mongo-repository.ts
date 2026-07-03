import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { RecordDispatchFailureInput } from '../../domain/repositories/ingestion-dispatch-failure.repository.interface';
import type { IIngestionDispatchFailureRepository } from '../../domain/repositories/ingestion-dispatch-failure.repository.interface';
import { IngestionDispatchFailure as IngestionDispatchFailureEntity } from '../../domain/entities/ingestion-dispatch-failure.entity';
import {
  IngestionDispatchFailure,
  IngestionDispatchFailureDocument,
} from '../schemas/ingestion-dispatch-failure.schema';

@Injectable()
export class IngestionDispatchFailureMongoRepository implements IIngestionDispatchFailureRepository {
  constructor(
    @InjectModel(IngestionDispatchFailure.name)
    private readonly model: Model<IngestionDispatchFailureDocument>,
  ) {}

  async recordFailure(input: RecordDispatchFailureInput): Promise<void> {
    await this.model.findOneAndUpdate(
      { webhookEventId: input.webhookEventId, resolvedAt: null },
      {
        $set: {
          tenantId: input.tenantId,
          correlationId: input.correlationId,
          lastError: input.reason,
          failedAt: new Date(),
        },
        $setOnInsert: { resolvedAt: null },
        $inc: { attempts: 1 },
      },
      { upsert: true },
    );
  }

  async findUnresolvedBatch(
    limit: number,
    maxAttempts: number,
  ): Promise<IngestionDispatchFailureEntity[]> {
    const docs = await this.model
      .find({ resolvedAt: null, attempts: { $lte: maxAttempts } })
      .sort({ failedAt: 1 })
      .limit(limit)
      .exec();
    return docs.map((doc) => this.toDomain(doc));
  }

  async markResolved(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      return;
    }
    await this.model.updateOne(
      { _id: id },
      { $set: { resolvedAt: new Date() } },
    );
  }

  private toDomain(
    doc: IngestionDispatchFailureDocument,
  ): IngestionDispatchFailureEntity {
    return new IngestionDispatchFailureEntity({
      id: doc.id,
      tenantId: doc.tenantId,
      webhookEventId: doc.webhookEventId,
      correlationId: doc.correlationId,
      lastError: doc.lastError,
      attempts: doc.attempts,
      failedAt: doc.failedAt,
      resolvedAt: doc.resolvedAt,
    });
  }
}
