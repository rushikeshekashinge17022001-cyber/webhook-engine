# 0005 — Ingestion hardening: rate limiting, bounded bodies, dispatch reconciliation

## Status

Accepted.

## Context

[ADR 0001](0001-idempotency-strategy.md) and the signature guard chain
(`TenantGuard` → `WebhookSignatureGuard`) already give ingestion its three
core properties: a fast ack, exactly-once storage via a unique
`(tenantId, idempotencyKey)` index, and rejection of spoofed/malformed
requests before anything is written. Those hold under normal operation and
are covered by `ingestion.e2e-spec.ts`.

Three things they don't cover, all specific to running this in front of
real, occasionally-hostile traffic rather than a trusted test harness:

1. **No floor under signature verification.** `TenantGuard` does a Mongo
   lookup before `WebhookSignatureGuard` even runs. Nothing bounds how many
   requests per second can reach that lookup — a flood of garbage requests
   (no rate limit needed to send them) costs a database round-trip each,
   before being rejected.
2. **No bound on request body size.** Nest's default body-parser limit
   (whatever express's own default is) was never a deliberate choice here —
   request bodies are buffered into memory before any guard runs, including
   the signature check, so an unbounded/mismatched limit is a memory-
   exhaustion vector on a public endpoint.
3. **The ingest path silently loses events under a Redis outage.**
   `IngestWebhookUseCase` durably stores the `WebhookEvent` in Mongo, then
   enqueues a BullMQ job to trigger evaluation. Those are two writes to two
   different stores. Worse, the shared BullMQ Redis connection
   (`app.module.ts`) is configured with `maxRetriesPerRequest: null` —
   required so BullMQ's own blocking commands don't give up mid-lock-renewal
   — which means a plain `await jobQueue.add()` on that same connection
   doesn't fail fast when Redis is unreachable, it **hangs** until Redis
   reconnects. That directly contradicts "acknowledged fast," and if the
   process were killed or the request timed out while hanging, the event
   would sit in Mongo forever with no job ever enqueued to evaluate it —
   "exactly once" quietly degrading to "zero times" for that record.

## Decision

**Rate limiting.** `ThrottlerModule` (global, so its guard is resolvable
from any module) with a configurable per-IP limit
(`INGEST_RATE_LIMIT_MAX` requests per `INGEST_RATE_LIMIT_TTL_MS`, default
300/60s). Applied as the *first* guard in
`@UseGuards(ThrottlerGuard, TenantGuard, WebhookSignatureGuard)` on the
ingest route specifically — order matters, since guards run in array order
and the point is to reject a flood before it costs a tenant lookup.

**Bounded body size.** `main.ts` now boots with `bodyParser: false` and
calls `app.useBodyParser('json'/'urlencoded', { limit: MAX_WEBHOOK_BODY_SIZE })`
explicitly (default `2mb`), rather than relying on whatever Nest/express
default was in effect. `rawBody: true` still applies to both parsers (Nest
forwards it internally), so signature verification is unaffected.

**Dispatch reconciliation.** `IngestWebhookUseCase.enqueueEvaluation()`
wraps `jobQueue.add()` in a bounded timeout (`ENQUEUE_TIMEOUT_MS`, default
3000ms) via `Promise.race`. The ack no longer waits on Redis being healthy:

- On success, behavior is unchanged from before this ADR.
- On failure or timeout, the error is caught (not thrown) and recorded as an
  `IngestionDispatchFailure` row — its own collection, mirroring
  `dead_letter_queue`'s shape and purpose but for the ingestion→queue
  hand-off instead of action execution. The event is still acked `202
  accepted`, because it *is* durably stored; only the hand-off to evaluation
  is what's pending.
- `DispatchReconciliationScheduler` (`@nestjs/schedule`, a self-registered
  `setInterval`, not `@Interval(fixedMs)`, so the period is configurable via
  `DISPATCH_RECONCILE_INTERVAL_MS` rather than a compile-time constant)
  sweeps unresolved rows every 30s by default and retries the same
  `jobQueue.add()` call, reusing the *same deterministic job id*
  (`evaluate-${webhookEventId}`, matching the original attempt). BullMQ
  treats re-adding a job with an id that already exists and hasn't completed
  as a no-op — so a false-positive failure (the original `add()` actually
  reached Redis but the *response* timed out) cannot produce a duplicate
  evaluation. This is the same "let the store's own identity semantics
  provide the guarantee" pattern ADR 0001 uses for ingestion itself, applied
  one hop further down the pipeline.
- Each failed retry bumps `attempts` on the same open row
  (`resolvedAt: null`) rather than creating a new one — enforced by a
  partial unique index on `webhookEventId` scoped to unresolved rows
  (`ingestion-dispatch-failure.indexes.ts`). Past `DISPATCH_RECONCILE_MAX_ATTEMPTS`
  (default 10), the scheduler stops retrying that row — mirroring
  `JOB_MAX_ATTEMPTS` dead-lettering an action, but there is currently no
  dashboard surface for these rows (see Consequences).

`IngestionDispatchFailure` is deliberately **not** wrapped in
`tenantScopePlugin`, unlike every other collection in this codebase. The
scheduler runs outside any HTTP request or BullMQ job — there is no
per-tenant context to seed `AsyncLocalStorage` with, and it must scan
*across* tenants in one sweep, which the plugin's structural per-tenant
filtering (ADR 0003) is specifically designed to prevent. This is safe
because no controller ever exposes the collection to a caller — it is
strictly an internal reconciliation ledger, not tenant-facing data.

## Consequences

- The ack path's only durability requirement is now "Mongo accepted the
  write" — Redis being slow or briefly down no longer risks either hanging
  the HTTP response or silently dropping the event's future evaluation.
- One more collection to reason about operationally. At real scale this
  needs the same treatment the README's scaling section already calls out
  for `dead_letter_queue`: pagination and a retention policy, since it's
  exactly the kind of row that accumulates unbounded during an extended
  Redis outage.
- No operator-facing endpoint for `ingestion_dispatch_failures` yet (unlike
  `GET /dead-letter` for actions) — today it's Mongo-shell/ops visibility
  only. A `GET /ingestion/dispatch-failures` endpoint is the natural
  follow-up once there's a dashboard surface that needs it.
- Rate limiting is per-IP, not per-tenant. A shared source IP fronting
  multiple tenants (unlikely for direct webhook delivery, more plausible
  behind a shared relay/proxy) would have its limit shared across them. Per-
  tenant limiting is a straightforward follow-up (key the throttler on
  `:tenantId` instead of/in addition to IP) if that scenario becomes real,
  not implemented here to avoid tuning a limit for a case that doesn't exist
  yet.
- The enqueue timeout (default 3s) trades a small amount of added latency
  under a *healthy* Redis (negligible — the timer is cleared on the first
  successful response) for a hard ceiling under a *degraded* one. Set too
  low, it would mark healthy-but-slow enqueues as failures more often than
  necessary; the default is deliberately generous relative to a normal
  Redis round-trip.
