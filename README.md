# Async Webhook Automation Engine

A multi-tenant service that ingests webhooks, matches them against
tenant-defined rules, and dispatches one or more actions per match — with
exactly-once ingestion, per-action retry/backoff, dead-lettering, and replay.

Backend: NestJS + MongoDB (Mongoose) + Redis/BullMQ.
Frontend: Next.js dashboard for rules, jobs, and dead letters.

## Contents

- [Setup](#setup)
- [Architecture at a glance](#architecture-at-a-glance)
- [Data model](#data-model)
- [Queue design](#queue-design)
- [Simulating a webhook](#simulating-a-webhook)
- [Triggering and replaying a failure](#triggering-and-replaying-a-failure)
- [Multi-tenancy](#multi-tenancy)
- [Testing](#testing)
- [Scaling this beyond a take-home](#scaling-this-beyond-a-take-home)
- [Architecture Decision Records](#architecture-decision-records)

## Setup

Requires Docker Desktop. Everything else (Mongo, Redis, the API, the web
dashboard) runs in containers.

```bash
docker compose up -d
```

- API: http://localhost:3000
- Web dashboard: http://localhost:3001
- Mongo: localhost:27017
- Redis: localhost:16379 on the host (container-to-container traffic uses
  6379 — the host port is remapped because Windows/Hyper-V reserves parts of
  the TCP range dynamically, which makes 6379 unreliable to bind directly on
  a Windows host; see the comment in `docker-compose.yml`)

To run the API outside Docker (e.g. for `test:e2e` against a live process),
copy `apps/api/.env.example` to `apps/api/.env` and adjust `MONGODB_URI` /
`REDIS_HOST` / `REDIS_PORT` to point at wherever Mongo/Redis are actually
listening, then:

```bash
npm install
npm run start:dev --workspace=apps/api
```

### Environment variables

All validated at boot (`apps/api/src/config/env.validation.ts`) — a missing
or malformed required variable fails fast with a clear message instead of
surfacing later as a confusing runtime error deep in a processor.

| Variable | Required | Default | Notes |
|---|---|---|---|
| `MONGODB_URI` | yes | — | |
| `REDIS_HOST` | yes | — | |
| `REDIS_PORT` | no | `6379` | |
| `REDIS_PASSWORD` | no | — | |
| `WEBHOOK_DEFAULT_SECRET` | yes | — | HMAC fallback for tenants without their own `webhookSecret`, and for any non-Shopify source |
| `SHOPIFY_WEBHOOK_SECRET` | yes | — | Fallback specifically for the `shopify` source adapter |
| `JOB_MAX_ATTEMPTS` | no | `5` | Retries per action before dead-lettering |
| `JOB_BACKOFF_MS` | no | `2000` | Base delay for exponential backoff between action attempts |
| `MAX_WEBHOOK_BODY_SIZE` | no | `2mb` | Request body cap on `/ingest/*` — see [ADR 0005](docs/adr/0005-ingestion-hardening.md) |
| `ENQUEUE_TIMEOUT_MS` | no | `3000` | How long ingestion waits for the evaluation job to enqueue before acking anyway and queuing it for reconciliation |
| `INGEST_RATE_LIMIT_TTL_MS` / `INGEST_RATE_LIMIT_MAX` | no | `60000` / `300` | Per-IP rate limit window/count on `/ingest/*` |
| `DISPATCH_RECONCILE_INTERVAL_MS` / `DISPATCH_RECONCILE_MAX_ATTEMPTS` | no | `30000` / `10` | How often, and how many times, the reconciliation sweep retries an event whose evaluation job failed to enqueue |
| `PORT` | no | `3000` | |
| `LOG_LEVEL` | no | `info` | |
| `CORS_ORIGIN` | no | `http://localhost:3001` | |

## Architecture at a glance

Each feature area (ingestion, rules, jobs, actions) follows a clean/DDD-lite
layering — see [ADR 0004](docs/adr/0004-clean-architecture-layering.md) for
the full rationale:

```
interface/       controllers, module wiring (NestJS-facing)
application/      use-cases, DTOs (orchestration, no framework imports)
domain/           entities, repository interfaces, domain services (zero
                  Mongoose/Nest imports — plain TypeScript)
infrastructure/   Mongoose schemas, repository implementations, BullMQ
                  processors/producers, HTTP adapters
```

`tenants` and `audit` are flat modules (no meaningful domain logic to
isolate) — the layering exists where it earns its keep, not everywhere.

Two registry/strategy patterns keep rule conditions and actions open for
extension without touching the evaluation/dispatch code:

- **Rule operators** (`equals`, `greaterThan`, `contains`, …) — each is an
  `RuleOperatorStrategy` provider tagged into a multi-provider token and
  looked up by name at evaluation time (`operator.registry.ts`).
- **Action executors** (`notify`, `crmUpdate`, …) — same pattern
  (`action-executor.registry.ts`). Adding a new action type means adding one
  new provider, not touching `ActionProcessor`.

## Data model

| Collection | Mutability | Why |
|---|---|---|
| `tenants` | mutable | Owns the webhook secret and active flag; anchors every other collection's isolation |
| `webhook_events` | **insert-only** | The immutable record of "what arrived" — `receivedAt` is set once and never changes; no `updatedAt` |
| `rules` | mutable, versioned | `version` increments on every update; never edited destructively so a `JobExecution` can record which `ruleVersion` it matched against |
| `job_executions` | mutable | One per (WebhookEvent, Rule) match; status advances as its `ActionAttempt` children complete |
| `action_attempts` | append-only per generation | One per action per attempt *generation* — a replay creates a new document rather than mutating the old one, so full history stays queryable (see [ADR 0002](docs/adr/0002-retry-backoff-and-flowproducer.md)) |
| `job_replays` | insert-only | Audit trail specifically for "someone replayed this job": who, when, which attempts it produced |
| `dead_letter_queue` | mutable (removed on successful reprocess... in practice just queried) | Its own collection, not a status enum on `JobExecution`, so an operator can list/query/reprocess exhausted actions directly without reconstructing state from job history |
| `audit_logs` | insert-only | Cross-cutting: tenant creation, rule create/update, replay triggers — every mutating action across modules, not just replays |
| `ingestion_dispatch_failures` | mutable | Not tenant-scoped like the rest — a system ledger of WebhookEvents whose evaluation job failed to enqueue (e.g. a Redis blip), swept by a scheduler until the hand-off succeeds. See [ADR 0005](docs/adr/0005-ingestion-hardening.md) |

Every tenant-scoped collection carries a `tenantId` and is covered by
`tenantScopePlugin` (see [ADR 0003](docs/adr/0003-tenant-isolation-mechanism.md)).
Indexes are declared per-collection under `apps/api/src/database/indexes/`
with a comment justifying each one — e.g. the unique compound index on
`(tenantId, idempotencyKey)` in `webhook-event.indexes.ts` is what makes
ingestion idempotent (see [ADR 0001](docs/adr/0001-idempotency-strategy.md)),
not just documented intent.

Correlation IDs propagate end-to-end: generated (or read from
`X-Correlation-Id`) at the HTTP boundary, carried through BullMQ job data,
stamped onto every `ActionAttempt` and `AuditLog` row, and echoed back in
every API response header — so a single failure can be traced across the
ingest request, the queue, and every downstream retry without cross-
referencing timestamps.

## Queue design

BullMQ `FlowProducer` models a rule match as one parent job (the
`JobExecution`, on the `jobs` queue) with one child job per action (on the
`actions` queue). Each child gets its own retry count and exponential
backoff; a single action's exhausted retries don't retry its siblings, and
BullMQ only runs the parent's own processor once every child has reached a
terminal state — full rationale, including why this beats one job looping
over actions internally, in
[ADR 0002](docs/adr/0002-retry-backoff-and-flowproducer.md).

Crash recovery relies on BullMQ's built-in lock renewal + stalled-job
detection (no custom heartbeat code) —
`apps/api/test/worker-crash-recovery.e2e-spec.ts` proves this with
deliberately short timeouts.

## Simulating a webhook

```bash
# create a tenant
curl -X POST http://localhost:3000/tenants \
  -H "Content-Type: application/json" \
  -d '{"name":"Acme","slug":"acme","webhookSecret":"acme-secret"}'
# → { "_id": "...", ... }

# create a rule
curl -X POST http://localhost:3000/rules \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: <tenantId>" \
  -d '{
    "name": "Notify on big orders",
    "source": "generic",
    "eventType": "order.created",
    "conditions": [{ "field": "total", "operator": "greaterThan", "value": 100 }],
    "actions": [{ "type": "notify", "config": { "url": "https://example.com/hook" } }]
  }'

# send a signed webhook
./scripts/send-webhook.sh <tenantId> acme-secret order.created '{"orderId":"1001","total":250}'
```

Resend the exact same request (same `IDEMPOTENCY_KEY`) to see the dedup
path — the response flips from `202 accepted` to `200 duplicate` and no
second `WebhookEvent`/job is created:

```bash
KEY=order-1001
IDEMPOTENCY_KEY=$KEY ./scripts/send-webhook.sh <tenantId> acme-secret order.created '{"orderId":"1001","total":250}'
IDEMPOTENCY_KEY=$KEY ./scripts/send-webhook.sh <tenantId> acme-secret order.created '{"orderId":"1001","total":250}'
```

Check the result:

```bash
curl http://localhost:3000/jobs -H "X-Tenant-Id: <tenantId>"
curl http://localhost:3000/jobs/<jobId> -H "X-Tenant-Id: <tenantId>"
```

Or use the dashboard at http://localhost:3001.

## Triggering and replaying a failure

Point a rule's action at something that will fail — e.g. a `notify` action
with no `url` in its config fails deterministically every attempt, or an
unreachable host fails until `JOB_MAX_ATTEMPTS` is exhausted. Once exhausted,
the `ActionAttempt` moves to `dead_letter` and a `DeadLetterQueue` entry is
created; the `JobExecution`'s aggregate status becomes `dead_letter` too
(dead-letter outranks a plain failure in the status precedence — see
`JobStatusDomainService`).

```bash
curl http://localhost:3000/dead-letter -H "X-Tenant-Id: <tenantId>"

# replay the whole job (re-dispatches every non-succeeded action)
curl -X POST http://localhost:3000/jobs/<jobId>/replay \
  -H "X-Tenant-Id: <tenantId>" \
  -H "Content-Type: application/json" \
  -d '{"triggeredBy":"you"}'

# or reprocess a single dead-lettered action standalone
curl -X POST http://localhost:3000/dead-letter/<entryId>/reprocess \
  -H "X-Tenant-Id: <tenantId>" \
  -H "Content-Type: application/json" \
  -d '{"triggeredBy":"you"}'
```

Replay creates a *new* `ActionAttempt` generation rather than mutating the
old one (already-succeeded actions are left untouched), and records a
`JobReplay` row (`GET /jobs/<jobId>/replays`) — see `apps/api/test/replay.e2e-spec.ts`
for the full assertion trail.

## Multi-tenancy

Every request resolves a tenant (via the `:tenantId` URL segment on
`/ingest/...` or the `X-Tenant-Id` header elsewhere) and enters an
`AsyncLocalStorage`-backed context before it reaches any handler. From that
point on, isolation is structural rather than something every query has to
remember: see [ADR 0003](docs/adr/0003-tenant-isolation-mechanism.md) and
`apps/api/test/tenant-isolation.e2e-spec.ts`, which deliberately exercises
repository methods that have *no* `tenantId` filter in their own query code
and proves cross-tenant reads/writes still fail.

## Testing

```bash
npm run test:e2e --workspace=apps/api   # boots the real AppModule against
                                         # mongodb-memory-server + real Redis
npm run build --workspace=apps/api
npm run lint --workspace=apps/api
```

e2e coverage: exactly-once ingestion + forged-signature rejection
(`ingestion.e2e-spec.ts`), partial action failure within one job
(`partial-action-failure.e2e-spec.ts`), dead-letter → replay → recovery
(`replay.e2e-spec.ts`), tenant isolation across four different attack
angles (`tenant-isolation.e2e-spec.ts`), and BullMQ crash recovery via lock
renewal/stalled-job detection (`worker-crash-recovery.e2e-spec.ts`).

`scripts/load-test.js` fires concurrent signed webhooks and reports
p50/p90/p95/p99 latency on the ingest ack path:

```bash
node scripts/load-test.js <tenantId> <secret> <totalRequests> <concurrency>
```

## Scaling this beyond a take-home

The design choices here were made assuming a single-region deployment with
moderate throughput. At meaningfully higher scale, the first things to
change:

- **Horizontal workers, not a bigger box.** `JobProcessor`/`ActionProcessor`
  are stateless BullMQ workers reading from Redis — running N instances of
  the API process (or splitting workers into their own deployment from the
  HTTP-facing process) scales queue throughput linearly with no code
  changes, since BullMQ's lock/stalled-job mechanism already handles
  multiple concurrent consumers safely.
- **Separate the ingest path from the worker path.** Right now one process
  does both. Under load, a slow/backed-up action queue shouldn't be able to
  slow down webhook *acceptance* (the fast, durable-write-then-ack path) —
  splitting them into separate deployments (and separate BullMQ
  `concurrency` tuning) isolates that.
- **Redis becomes the bottleneck before Mongo does**, most likely — BullMQ's
  per-job Redis round-trips (add, lock, progress, complete) dominate at high
  job volume. Redis Cluster or a managed Redis with enough IOPS headroom,
  plus batching where BullMQ supports it, is the next lever.
- **Mongo**: the `(tenantId, idempotencyKey)` unique index and the
  `tenantId`-prefixed indexes throughout are already shard-key-friendly if
  it comes to that — `tenantId` as (part of) a shard key keeps each tenant's
  writes/reads local to one shard, which also happens to line up with the
  natural “noisy neighbor” isolation boundary for a multi-tenant system.
- **Dead-letter volume**: at scale, a single `dead_letter_queue` collection
  queried without pagination (as the take-home's `GET /dead-letter` does)
  won't hold up — add pagination/cursoring and probably a retention/archival
  policy, since dead letters are exactly the rows most likely to accumulate
  unbounded during an upstream outage.
- **Idempotency key collisions across a very high-cardinality tenant set**
  are already handled correctly (compound unique index, not a global one),
  so no change needed there even at scale.

## Architecture Decision Records

- [0001 — Idempotency strategy](docs/adr/0001-idempotency-strategy.md)
- [0002 — Retry/backoff and FlowProducer](docs/adr/0002-retry-backoff-and-flowproducer.md)
- [0003 — Tenant isolation mechanism](docs/adr/0003-tenant-isolation-mechanism.md)
- [0004 — Clean architecture layering](docs/adr/0004-clean-architecture-layering.md)
- [0005 — Ingestion hardening: rate limiting, bounded bodies, dispatch reconciliation](docs/adr/0005-ingestion-hardening.md)


