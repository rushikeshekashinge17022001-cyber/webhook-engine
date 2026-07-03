# 0004 — Clean/DDD-lite architecture layering

## Status

Accepted.

## Context

This service has real domain logic worth protecting from framework churn:
rule matching, job status aggregation, retry/replay semantics. It also has
a lot of code that is *purely* framework wiring (controllers, DTOs,
Mongoose schemas) with no domain logic at all. Applying the same amount of
layering ceremony everywhere either over-engineers the simple parts
(`tenants`, `audit` — a handful of CRUD operations with no rules to
protect) or under-protects the complex parts (rule evaluation, job status
derivation, retry/replay orchestration).

## Decision

`ingestion`, `rules`, `jobs`, and `actions` — the four modules with actual
domain logic — follow a four-layer structure:

```
interface/        NestJS controllers, module wiring. Talks HTTP in, calls
                   application/ out. No domain logic.
application/       Use-cases (one class, one verb: IngestWebhookUseCase,
                   EvaluateRuleUseCase, ReplayJobUseCase, ...) and DTOs.
                   Orchestrates domain + repositories; imports Nest for DI
                   decorators only, never Mongoose.
domain/            Entities, repository *interfaces*, domain services,
                   strategy/registry ports. Zero @nestjs/* or mongoose
                   imports — plain TypeScript. This is the part that would
                   survive a framework rewrite unchanged.
infrastructure/    Mongoose schemas, repository implementations, BullMQ
                   processors/producers/queues, HTTP source adapters. The
                   only layer that knows Mongoose or BullMQ exist.
```

`tenants` and `audit` stay flat (no `domain`/`application`/`infrastructure`
split) — a `TenantsService` with five methods and no business rules beyond
"insert this, look this up" does not benefit from four layers of
indirection to get there, and forcing it into the same shape as `jobs`
would be structure without a reason.

Dependency direction is enforced by what each layer is *allowed* to import,
not just documented as a convention:

- `domain/` imports nothing outside itself and other `domain/` code —
  concretely, `IJobExecutionRepository`
  (`domain/repositories/job-execution.repository.interface.ts`) declares
  its shape in terms of the `JobExecution` entity only; a
  Mongoose-specific type never appears in a domain-layer signature.
- `infrastructure/` implements those interfaces (`JobExecutionMongoRepository
  implements IJobExecutionRepository`) and is the only place a Mongoose
  schema or model is imported.
- `application/` depends on domain interfaces via NestJS's DI token pattern
  (`@Inject(JOB_EXECUTION_REPOSITORY)` — a `Symbol`, not a class reference)
  so it never needs to import the concrete infrastructure implementation;
  the module's provider wiring (`{ provide: JOB_EXECUTION_REPOSITORY,
  useClass: JobExecutionMongoRepository }`) is the only place the two are
  connected.

Two cross-cutting patterns needed the same kind of seam, for a different
reason — extensibility rather than testability:

- **Rule operators** (`equals`/`greaterThan`/`contains`) and **action
  executors** (`notify`/`crmUpdate`) are each a strategy interface
  (`RuleOperatorStrategy`, `ActionExecutorStrategy`) plus a registry that
  looks one up by name. Since NestJS has no Angular-style `multi: true`
  provider, each registry's constructor takes an array injected behind one
  `Symbol` token (e.g. `RULE_OPERATOR_STRATEGIES`), and the module's
  `providers` array supplies that array via a `useFactory` listing every
  strategy class. Adding a new operator or action type means writing one
  new class and adding one line to that factory — `RuleConditionEvaluator`,
  `ActionProcessor`, and everything else that consumes the registry never
  changes.

`JobsModule` and `ActionsModule` have a genuine mutual dependency —
`JobsModule`'s `ActionProcessor` needs `ActionsModule`'s executor registry
and DLQ repository, while `ActionsModule`'s `DeadLetterController` needs
`JobsModule`'s `ACTION_ATTEMPT_REPOSITORY` and `JOB_DISPATCHER` for
reprocessing. Both modules wrap their `imports` of each other in
`forwardRef(() => OtherModule)`. This is a module-level circular reference
(NestJS resolves the DI graph in two passes for these), not a file-level
circular `import` — the injected tokens are plain `Symbol`s with no
compile-time circular file dependency, only the `@Module({ imports: [...] })`
declaration needs `forwardRef`.

## Consequences

- The domain layer is trivially unit-testable without Mongo or Nest's
  testing module — `JobStatusDomainService.deriveStatus()` is a pure
  function over an array of plain `ActionAttempt` objects.
- Swapping Mongoose for a different persistence layer would touch
  `infrastructure/` and the module's provider wiring only — every
  `application/` use-case and every `domain/` type is unaffected, because
  none of them import Mongoose in the first place.
- The cost is more files and more indirection than a single-layer
  "controller calls Mongoose model directly" implementation would have.
  That cost is deliberately not paid in `tenants`/`audit`, where there's no
  domain complexity to protect.
- `forwardRef` between `JobsModule` and `ActionsModule` is a real, visible
  wart — it's the honest reflection of an actual mutual dependency, not
  something a cleverer module boundary would necessarily eliminate (the
  dead-letter reprocess flow and the action-execution flow legitimately
  need each other's pieces). Splitting either module further to avoid it
  was judged not worth the added indirection for a take-home of this size.
