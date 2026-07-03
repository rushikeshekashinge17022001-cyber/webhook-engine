import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type TenantDocument = HydratedDocument<Tenant>;

/**
 * Not tenant-scoped by tenantScopePlugin — this collection defines tenants,
 * so there is no ambient "current tenant" to filter by when creating one,
 * and every other collection's isolation is anchored to this one.
 */
@Schema({ timestamps: true, collection: 'tenants' })
export class Tenant {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, unique: true, trim: true, lowercase: true })
  slug!: string;

  @Prop({ default: true })
  active!: boolean;

  /** Per-tenant HMAC secret for webhook signature verification (Phase 2). Falls back to WEBHOOK_DEFAULT_SECRET when unset. */
  @Prop()
  webhookSecret?: string;
}

export const TenantSchema = SchemaFactory.createForClass(Tenant);
