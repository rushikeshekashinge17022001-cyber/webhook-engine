import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { tenantScopePlugin } from '../../../../common/plugins/tenant-scope.plugin';
import { WEBHOOK_EVENT_INDEXES } from '../../../../database/indexes/webhook-event.indexes';

export type WebhookEventDocument = HydratedDocument<WebhookEvent>;

/**
 * timestamps: false — this collection is insert-only, so there is no
 * updatedAt to track. receivedAt is set explicitly at insert time and never
 * changes.
 */
@Schema({ collection: 'webhook_events', timestamps: false })
export class WebhookEvent {
  @Prop({ required: true })
  tenantId!: string;

  @Prop({ required: true })
  source!: string;

  @Prop({ required: true })
  eventType!: string;

  @Prop({ required: true })
  idempotencyKey!: string;

  @Prop({ required: true })
  correlationId!: string;

  @Prop({ type: Object, required: true })
  payload!: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  headers!: Record<string, string>;

  @Prop({ required: true })
  receivedAt!: Date;
}

export const WebhookEventSchema = SchemaFactory.createForClass(WebhookEvent);
WebhookEventSchema.plugin(tenantScopePlugin);
for (const [fields, options] of WEBHOOK_EVENT_INDEXES) {
  WebhookEventSchema.index(fields, options);
}
