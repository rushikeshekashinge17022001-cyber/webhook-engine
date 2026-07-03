import { Aggregate, Query, Schema } from 'mongoose';
import { getCurrentTenantId } from '../context/tenant-context';

interface TenantScopedDocument {
  isNew: boolean;
  tenantId: string;
}

/**
 * Structural tenant isolation: attach this plugin to every tenant-scoped
 * schema (Rule, JobExecution, ActionAttempt, JobReplay, DeadLetterQueue,
 * AuditLog, WebhookEvent). It injects the current tenant id — read from
 * AsyncLocalStorage, never a function argument — into every query and every
 * new document.
 *
 * The point: a developer who writes `Model.find({ status: 'failed' })` on a
 * new endpoint, forgetting a `.where('tenantId', ...)` clause, still cannot
 * read another tenant's rows. The plugin re-applies the filter last, after
 * whatever conditions the query code already set, so it can't be bypassed
 * by a query that happens to set its own (wrong) tenantId condition either.
 *
 * Requires the schema to be used only inside code that runs within
 * runWithRequestContext() (HTTP requests via TenantContextInterceptor, or
 * BullMQ processors that re-enter the context from job data) — see
 * docs/adr/0003-tenant-isolation-mechanism.md.
 */
export function tenantScopePlugin(schema: Schema): void {
  // pre('validate'), not pre('save'): Mongoose runs schema validation
  // (which enforces `tenantId` as a required field) in the validate phase,
  // and validate always runs *before* save middleware. Setting tenantId in
  // a pre('save') hook is too late — the required-field check already
  // fails first, rejecting every new document before this ever runs.
  //
  // Mongoose 9's pre-hooks are Promise/void-based (no next() callback) —
  // throwing synchronously here is what turns into a validation error.
  schema.pre('validate', function (this: TenantScopedDocument) {
    const tenantId = getCurrentTenantId();
    if (this.isNew) {
      this.tenantId = tenantId;
    } else if (this.tenantId !== tenantId) {
      throw new Error(
        'Cross-tenant write blocked: document tenantId does not match request tenant context',
      );
    }
  });

  schema.pre(/^find/, function (this: Query<unknown, unknown>) {
    this.where({ tenantId: getCurrentTenantId() });
  });

  schema.pre(
    [
      'countDocuments',
      'deleteOne',
      'deleteMany',
      'updateOne',
      'updateMany',
      'replaceOne',
    ],
    function (this: Query<unknown, unknown>) {
      this.where({ tenantId: getCurrentTenantId() });
    },
  );

  schema.pre('aggregate', function (this: Aggregate<unknown[]>) {
    this.pipeline().unshift({ $match: { tenantId: getCurrentTenantId() } });
  });
}
