# 0001 — Idempotency strategy

## Status

Accepted.

## Context

Webhook senders retry on timeout, on a non-2xx response, or just because
their own delivery infrastructure guarantees at-least-once. A production
webhook receiver has to treat "the same event arrived twice" as the normal
case, not an edge case — and it has to do so *before* any side effect
(enqueuing a job, dispatching an action) happens a second time.

Two ways to get this wrong that look correct under light testing:

- **Check-then-insert**: query for an existing `WebhookEvent` with the same
  idempotency key, insert only if none is found. Racy under concurrent
  delivery of the same event (two requests both pass the check before
  either has inserted) — exactly the scenario retries create, since a
  sender that times out often fires the retry while the first request is
  still in flight.
- **Application-level locking** (mutex per idempotency key, distributed
  lock, etc.): closes the race but adds a coordination point and failure
  mode (lock service down, lock held by a crashed process) that doesn't
  need to exist here.

## Decision

A unique compound index on `(tenantId, idempotencyKey)` on the
`webhook_events` collection (`apps/api/src/database/indexes/webhook-event.indexes.ts`)
is the actual enforcement mechanism, not a query pattern in application
code. `WebhookEventMongoRepository.create()` just inserts; MongoDB rejects a
second insert with the same `(tenantId, idempotencyKey)` pair with an
E11000 duplicate-key error, which the repository translates into
`DuplicateWebhookEventError`. `IngestWebhookUseCase` catches that specific
error and returns `{ status: 'duplicate' }` instead of propagating a 500 —
from the caller's perspective, resending the same request is a safe no-op
that still gets a fast, successful-looking ack (`200`, vs `202` for the
first delivery).

Concurrent duplicate deliveries are handled correctly by construction: both
inserts race at the database, exactly one wins, and the loser gets a
well-defined, catchable error — no distributed lock, no read-then-write
window.

The idempotency key itself: if the sender provides `X-Idempotency-Key`, we
use it. If not, we fall back to a SHA-256 hash of the raw request body — a
byte-identical resend of a payload with no idempotency key is still treated
as a duplicate, without requiring every source adapter to guarantee it
sends that header.

The index is scoped to `(tenantId, idempotencyKey)`, not a bare
`idempotencyKey`, so two different tenants using the same key value (e.g.
both happen to key off their own `orderId: "1001"`) never collide with each
other.

## Consequences

- Idempotency is enforced at the one place it can't be bypassed — a new
  endpoint or a bug in `IngestWebhookUseCase` cannot accidentally create a
  duplicate `WebhookEvent`, because the database itself refuses it.
- The dedup window is unbounded — there's no TTL on `webhook_events`, so a
  resend a year later still dedupes correctly. This trades "no need to
  reason about a retry window" for storage growth, which is an accepted
  cost documented in the scaling section of the README (candidate for
  archival at real scale, same as the dead-letter collection).
- This only protects `WebhookEvent` creation. It does not make downstream
  action execution idempotent — a `notify` action that succeeds but whose
  success response is lost (e.g. we time out reading it) will be retried
  and may fire twice at the destination. That's a distinct problem (action-
  level idempotency is the receiving system's responsibility, e.g. via a
  request ID it dedupes on) that this take-home does not attempt to solve.
