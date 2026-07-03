# 0003 — Tenant isolation mechanism

## Status

Accepted.

## Context

Every collection except `tenants` itself carries a `tenantId`. The obvious
approach — every repository method takes or closes over a `tenantId` and
includes it in its own query — works right up until a developer (on a
deadline, six months from now, having never read this file) adds a new
endpoint or repository method and forgets the filter. That bug is silent:
the query still runs, still returns data, just data belonging to the wrong
tenant. Nothing in a manual test or a naive integration test necessarily
catches it, because the code path *looks* correct — it queries a
collection and returns results.

The failure mode we're specifically defending against is not "an attacker
bypasses auth" (`TenantGuard`/`WebhookSignatureGuard` are a separate
concern) — it's "correct-looking application code that forgot one line."

## Decision

Tenant scoping is enforced by a Mongoose plugin
(`apps/api/src/common/plugins/tenant-scope.plugin.ts`), attached to every
tenant-scoped schema, that reads the current tenant from
`AsyncLocalStorage` — never from a function argument — and applies it
*after* whatever the calling code already did:

- `pre('validate')`: on a new document, sets `tenantId` from the ambient
  context (so callers don't pass it explicitly — one less place to get
  wrong). On an update to an existing document, throws if the document's
  `tenantId` doesn't match the ambient context (blocks a cross-tenant
  write even if the document was somehow loaded first). This is
  `pre('validate')`, not `pre('save')`, because Mongoose runs schema
  validation — which enforces `tenantId` as a required field — *before*
  save middleware; a `pre('save')` hook would run too late, and every new
  document would fail its own required-field check before the hook that
  was supposed to supply the value ever ran. (This was an actual bug
  during development, caught by `tenant-isolation.e2e-spec.ts` — the
  fastest confirmation that the ordering mattered, not something derived
  from the Mongoose docs up front.)
- `pre(/^find/)`, `pre(['countDocuments', 'deleteOne', 'deleteMany',
  'updateOne', 'updateMany', 'replaceOne'])`: appends `.where({ tenantId })`
  to the query, regardless of what conditions the query already had.
- `pre('aggregate')`: unshifts a `$match: { tenantId }` stage onto the
  pipeline.

The ambient tenant context itself (`apps/api/src/common/context/tenant-context.ts`)
is populated once per unit of work, not passed manually thereafter:

- HTTP requests: `TenantContextInterceptor` resolves the tenant (from the
  `:tenantId` route param on `/ingest/...`, or `X-Tenant-Id` elsewhere,
  after `TenantGuard` has already validated it exists and is active) and
  wraps the rest of the request pipeline in
  `AsyncLocalStorage.run({ tenantId, correlationId }, next)`.
- BullMQ job processors: there is no ambient HTTP request inside a worker,
  so `job.processor.ts`/`action.processor.ts` re-enter the same context
  explicitly from the job's own data (`tenantId`/`correlationId` were
  stored on the job at dispatch time) via `runWithRequestContext(...)`.

If code runs without ever having called `runWithRequestContext` — a
background script, a bug in a future endpoint that skips the interceptor —
`getCurrentTenantId()` throws rather than silently returning no filter.
Fail closed, not open.

Domain-layer repository interfaces do not accept a `tenantId` parameter at
all (see [ADR 0004](0004-clean-architecture-layering.md)) — there is
structurally nowhere to pass one, which is a second, compile-time-adjacent
reinforcement of "isolation is not something call sites opt into."

## Consequences

- `apps/api/test/tenant-isolation.e2e-spec.ts` deliberately exercises
  `RuleMongoRepository` methods whose own query code has *no* `tenantId`
  filter (e.g. `findById(id)` is a plain `this.ruleModel.findById(id)`) and
  confirms cross-tenant reads still return 404 and cross-tenant writes
  still throw — proving the plugin, not a remembered convention, is what's
  doing the work.
- The `tenants` collection itself is deliberately *not* covered by the
  plugin — it defines tenants, so there is no ambient "current tenant" to
  filter by when creating one, and every other collection's isolation is
  anchored to it.
- This is process-local isolation (an `AsyncLocalStorage` context per
  request/job), not database-level isolation (e.g. separate databases or
  row-level security enforced by MongoDB itself). A bug that somehow
  constructs a Mongoose query against the tenant-scoped model *outside*
  any request/job context — rather than merely forgetting a filter within
  one — is still possible in theory; the "throw if no context" behavior
  converts that into a loud failure instead of a silent leak, which is the
  achievable guarantee at this layer.
- Cross-tenant *write* detection (`pre('validate')`'s tenantId-mismatch
  check) only fires when application code loads a document under one
  tenant's context and then saves it under another's — it doesn't prevent
  a raw `updateOne`/`updateMany` from targeting another tenant's rows,
  which is why those verbs also get the `.where({ tenantId })` injection
  independently, not just relying on the load-then-save check.
