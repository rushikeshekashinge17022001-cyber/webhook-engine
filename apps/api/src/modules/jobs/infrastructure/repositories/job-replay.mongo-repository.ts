import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  IJobReplayRepository,
  NewJobReplay,
} from '../../domain/repositories/job-replay.repository.interface';
import { JobReplay as JobReplayEntity } from '../../domain/entities/job-replay.entity';
import { JobReplay, JobReplayDocument } from '../schemas/job-replay.schema';

@Injectable()
export class JobReplayMongoRepository implements IJobReplayRepository {
  constructor(
    @InjectModel(JobReplay.name)
    private readonly jobReplayModel: Model<JobReplayDocument>,
  ) {}

  async create(replay: NewJobReplay): Promise<JobReplayEntity> {
    const doc = await this.jobReplayModel.create(replay);
    return this.toDomain(doc);
  }

  async findByJobExecutionId(
    jobExecutionId: string,
  ): Promise<JobReplayEntity[]> {
    const docs = await this.jobReplayModel
      .find({ jobExecutionId })
      .sort({ triggeredAt: -1 })
      .exec();
    return docs.map((doc) => this.toDomain(doc));
  }

  private toDomain(doc: JobReplayDocument): JobReplayEntity {
    return new JobReplayEntity({
      id: doc.id,
      tenantId: doc.tenantId,
      jobExecutionId: doc.jobExecutionId,
      triggeredBy: doc.triggeredBy,
      triggeredAt: doc.triggeredAt,
      correlationId: doc.correlationId,
      resultingActionAttemptIds: doc.resultingActionAttemptIds,
    });
  }
}
