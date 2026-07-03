import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { runWithRequestContext } from '../../common/context/tenant-context';
import {
  generateCorrelationId,
  getCurrentCorrelationId,
} from '../../common/context/correlation-id';
import { AuditLog, AuditLogDocument } from './audit-log.schema';

export interface AuditEntry {
  tenantId: string;
  action: string;
  entityType: string;
  entityId: string;
  actor?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Write-only, called by other modules (rules, jobs) on mutating actions.
 * Takes tenantId explicitly rather than reading it from ambient context,
 * because callers like "tenant created" fire before any tenant-scoped
 * request context exists — record() establishes its own context for the
 * write so tenantScopePlugin's save hook always has what it needs.
 */
@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
  ) {}

  async record(entry: AuditEntry): Promise<void> {
    const correlationId = getCurrentCorrelationId() ?? generateCorrelationId();
    await runWithRequestContext(
      { tenantId: entry.tenantId, correlationId },
      () => this.auditLogModel.create({ ...entry, correlationId }),
    );
  }

  /**
   * Tenant-scoped by tenantScopePlugin off the active request context (set
   * by TenantGuard/TenantContextInterceptor) — same pattern as
   * dead-letter.controller.ts's findMany(), no explicit tenantId filter
   * needed here.
   */
  async findMany(): Promise<AuditLogDocument[]> {
    return this.auditLogModel.find().sort({ createdAt: -1 }).exec();
  }
}
