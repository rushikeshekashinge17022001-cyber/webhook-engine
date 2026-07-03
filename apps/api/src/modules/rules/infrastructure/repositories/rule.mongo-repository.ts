import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  IRuleRepository,
  NewRule,
  RuleFilter,
  RulePatch,
} from '../../domain/repositories/rule.repository.interface';
import { Rule as RuleEntity } from '../../domain/entities/rule.entity';
import { Rule, RuleDocument } from '../schemas/rule.schema';

@Injectable()
export class RuleMongoRepository implements IRuleRepository {
  constructor(
    @InjectModel(Rule.name) private readonly ruleModel: Model<RuleDocument>,
  ) {}

  async create(rule: NewRule): Promise<RuleEntity> {
    const doc = await this.ruleModel.create({
      ...rule,
      active: true,
      version: 1,
    });
    return this.toDomain(doc);
  }

  async findById(id: string): Promise<RuleEntity | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await this.ruleModel.findById(id).exec();
    return doc ? this.toDomain(doc) : null;
  }

  async findMany(filter: RuleFilter = {}): Promise<RuleEntity[]> {
    const docs = await this.ruleModel.find(filter).exec();
    return docs.map((doc) => this.toDomain(doc));
  }

  async update(id: string, patch: RulePatch): Promise<RuleEntity> {
    const doc = await this.ruleModel
      .findByIdAndUpdate(
        id,
        { $set: patch, $inc: { version: 1 } },
        { new: true },
      )
      .exec();
    if (!doc) {
      throw new NotFoundException(`Rule ${id} not found`);
    }
    return this.toDomain(doc);
  }

  private toDomain(doc: RuleDocument): RuleEntity {
    return new RuleEntity({
      id: doc.id,
      tenantId: doc.tenantId,
      name: doc.name,
      source: doc.source,
      eventType: doc.eventType,
      conditions: doc.conditions,
      actions: doc.actions,
      active: doc.active,
      version: doc.version,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
  }
}
