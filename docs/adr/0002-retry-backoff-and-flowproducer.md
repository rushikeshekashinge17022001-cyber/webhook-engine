# 0002 — Retry/backoff strategy and BullMQ FlowProducer

## Status

Accepted.

## Context

A rule can have more than one action (e.g. notify Slack *and* update a
CRM). Two questions follow directly from that:

1. If one action fails and the other succeeds, what does "the job's status"
   even mean, and how does an operator see that nuance instead of a flat
   success/fail?
2. If an action fails transiently (endpoint down for 10 seconds), it should
   retry with backoff — but a retry of *that* action should not re-run the
   action that already succeeded.

The naive implementation — one BullMQ job per `JobExecution` whose
processor loops over all actions internally, retrying the whole job on any
failure — fails both: a retry re-executes every action from scratch
(including already-succeeded ones, which may not be safe to repeat), and
"job status" degrades to whatever the last exception was, with no
structured way to say "2 of 3 actions succeeded, 1 is retrying."

## Decision

Model each rule match as a BullMQ **Flow**: one parent job (the
`JobExecution`, on the `jobs` queue, job name `job-execution`) with one
child job per action (on the `actions` queue, job name `action-attempt`).
See `apps/api/src/modules/jobs/infrastructure/queues/job.flow-producer.ts`.

- Each child gets its **own** `attempts`/`backoff` (exponential, base delay
  `JOB_BACKOFF_MS`, count `JOB_MAX_ATTEMPTS`) — a failing `notify` action
  retries independently of a succeeding `crmUpdate` action in the same job.
- Child job IDs are the `ActionAttempt`'s Mongo `_id`. A fresh
  `ActionAttempt` document (and therefore fresh ID) is created for every
  dispatch — first run, replay, or DLQ reprocess — so there is never a job
  ID collision, and the full history of every attempt generation stays
  queryable rather than being overwritten.
- Children are created with `removeDependencyOnFailure: true`. Without it,
  BullMQ's Flow only resolves the parent's dependency count on a
  *completed* child — a permanently-failed child (retries exhausted) leaves
  the parent waiting forever. With it, the parent's own processor still
  runs once every child reaches *any* terminal state (completed or
  exhausted-failed), and its job is purely aggregation: recompute the
  `JobExecution`'s status from its children via `JobStatusDomainService`
  (`apps/api/src/modules/jobs/domain/services/job-status.domain-service.ts`).
- The parent job ID is `${jobExecutionId}-${randomUUID()}`, not the fixed
  `jobExecutionId` — a replay dispatches a *new* flow for the same
  `JobExecution`, and BullMQ job IDs must be unique per queue even across
  completed jobs, so a fixed ID would collide with the original flow's
  parent on the very first replay.

`JobStatusDomainService.deriveStatus()` only considers the highest
`attemptNumber` per `(actionType, actionConfig)` slot — the *current*
generation — when computing the aggregate. Without that, a successful
replay could never clear a `dead_letter` status inherited from the
generation it replaced, since the old failed `ActionAttempt` document is
never deleted (see [ADR — data model](../../README.md#data-model), append-
only per generation). Status precedence, most severe first: any
pending/running child → `running`; else any `dead_letter` → `dead_letter`;
else any `failed` → `failed`; else `completed`.

Crash recovery is BullMQ's built-in mechanism, not custom code: a worker
renews its lock on a job periodically while processing it; if a worker
dies mid-job, the lock expires, and BullMQ's stalled-job detection makes
the job available to another worker. `apps/api/test/worker-crash-recovery.e2e-spec.ts`
proves this with deliberately short `lockDuration`/`stalledInterval` rather
than waiting out the 30s production defaults.

## Consequences

- Per-action retry/backoff and per-action failure visibility, without any
  hand-rolled aggregation state machine — BullMQ's dependency tracking
  *is* the state machine; `JobStatusDomainService` just interprets its
  outcome.
- One extra Redis round-trip's worth of bookkeeping per action compared to
  a single looping job, and a parent-job processor that does no "real"
  work besides recomputation — an acceptable, small cost for the
  visibility and independent-retry properties.
- `removeDependencyOnFailure` means the parent always eventually runs, but
  it also means a permanently-exhausted action does not, by itself, halt
  or roll back the rest of the flow — which is exactly the desired
  behavior for independent actions, but would be wrong for actions with a
  real ordering dependency. This design assumes a rule's actions are
  independent; a future "action B only after A succeeds" feature would
  need a different mechanism (e.g. explicit dependency edges between
  children, which FlowProducer also supports), not fit into this ADR's
  current model.
- Replay and DLQ-reprocess reuse the same dispatch path
  (`IJobDispatcher#dispatch` for a full replay's flow,
  `#redispatchAction` for a single standalone action) rather than a
  separate retry mechanism — see `replay-job.use-case.ts` and
  `reprocess-dead-letter.use-case.ts` — so there is exactly one code path
  that knows how to run an action, whether it's the first attempt or the
  fifth.
