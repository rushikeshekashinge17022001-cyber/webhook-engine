import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  IWebhookEventRepository,
  NewWebhookEvent,
} from '../../domain/repositories/webhook-event.repository.interface';
import { WebhookEvent as WebhookEventEntity } from '../../domain/entities/webhook-event.entity';
import { DuplicateWebhookEventError } from '../../domain/errors/duplicate-webhook-event.error';
import {
  WebhookEvent,
  WebhookEventDocument,
} from '../schemas/webhook-event.schema';

const DUPLICATE_KEY_ERROR_CODE = 11000;

@Injectable()
export class WebhookEventMongoRepository implements IWebhookEventRepository {
  constructor(
    @InjectModel(WebhookEvent.name)
    private readonly webhookEventModel: Model<WebhookEventDocument>,
  ) {}

  async create(event: NewWebhookEvent): Promise<WebhookEventEntity> {
    try {
      const doc = await this.webhookEventModel.create(event);
      return this.toDomain(doc);
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        throw new DuplicateWebhookEventError(
          event.tenantId,
          event.idempotencyKey,
        );
      }
      throw error;
    }
  }

  async findById(id: string): Promise<WebhookEventEntity | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await this.webhookEventModel.findById(id).exec();
    return doc ? this.toDomain(doc) : null;
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: number }).code === DUPLICATE_KEY_ERROR_CODE
    );
  }

  private toDomain(doc: WebhookEventDocument): WebhookEventEntity {
    return new WebhookEventEntity({
      id: doc.id,
      tenantId: doc.tenantId,
      source: doc.source,
      eventType: doc.eventType,
      idempotencyKey: doc.idempotencyKey,
      correlationId: doc.correlationId,
      payload: doc.payload,
      headers: doc.headers,
      receivedAt: doc.receivedAt,
    });
  }
}
