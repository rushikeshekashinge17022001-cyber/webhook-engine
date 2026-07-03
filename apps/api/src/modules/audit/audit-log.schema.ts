import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { tenantScopePlugin } from '../../common/plugins/tenant-scope.plugin';
import { AUDIT_LOG_INDEXES } from '../../database/indexes/audit-log.indexes';

export type AuditLogDocument = HydratedDocument<AuditLog>;

/**
 * Cross-cutting, append-only: tenant/rule creation, rule edits, replay
 * triggers. Kept separate from JobReplay (which is specifically about
 * "someone replayed this job") because AuditLog covers every mutating
 * action across modules, not just replays.
 */
@Schema({ timestamps: true, collection: 'audit_logs' })
export class AuditLog {
  @Prop({ required: true })
  tenantId!: string;

  /** e.g. 'tenant.created', 'rule.created', 'rule.updated', 'job.replayed'. */
  @Prop({ required: true })
  action!: string;

  @Prop({ required: true })
  entityType!: string;

  @Prop({ required: true })
  entityId!: string;

  /** Who/what triggered it — 'system' or an operator/tenant identifier. Full auth is out of scope per the brief. */
  @Prop()
  actor?: string;

  @Prop()
  correlationId?: string;

  @Prop({ type: Object })
  metadata?: Record<string, unknown>;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.plugin(tenantScopePlugin);
for (const [fields, options] of AUDIT_LOG_INDEXES) {
  AuditLogSchema.index(fields, options);
}
