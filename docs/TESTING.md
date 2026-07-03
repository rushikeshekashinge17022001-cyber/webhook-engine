# Testing Guide

Step-by-step commands to run the project from a clean checkout, exercise every
reliability behavior called out in the brief, and record the Loom demo. Every
command below is copy-pasteable against a stock `docker compose up -d`.

Run all commands from the repo root (`webhook-engine/`) in a bash shell (Git
Bash on Windows works fine — the `send-webhook.sh` script needs `openssl`,
which Git Bash ships with).

## Contents

- [0. Start the stack](#0-start-the-stack)
- [1. Create a tenant](#1-create-a-tenant)
- [2. Create rules](#2-create-rules-two-action-types)
- [3. Send a webhook (happy path)](#3-send-a-webhook-happy-path)
- [4. Prove exactly-once (duplicate delivery)](#4-prove-exactly-once-duplicate-delivery)
- [5. Prove spoofed requests are rejected](#5-prove-spoofed-requests-are-rejected)
- [6. Trigger an action failure and watch it dead-letter](#6-trigger-an-action-failure-and-watch-it-dead-letter)
- [7. Replay](#7-replay)
- [8. Crash the worker mid-job and recover](#8-crash-the-worker-mid-job-and-recover)
- [9. Prove tenant isolation](#9-prove-tenant-isolation)
- [10. Automated test suite](#10-automated-test-suite)
- [11. Load test](#11-load-test)
- [Loom recording script](#loom-recording-script)

## 0. Start the stack

```bash
docker compose up -d
curl http://localhost:3000/health
# → {"status":"ok"}
```

Dashboard: http://localhost:3001. Give Mongo/Redis a few seconds to become
healthy on first boot before hitting `/health`.

## 1. Create a tenant

```bash
curl -s -X POST http://localhost:3000/tenants \
  -H "Content-Type: application/json" \
  -d '{"name":"Acme","slug":"acme","webhookSecret":"acme-secret"}' | tee /tmp/tenant.json

TENANT_ID=$(node -e "console.log(require('/tmp/tenant.json')._id)")
echo "TENANT_ID=$TENANT_ID"
```

(No `curl | jq` dependency assumed — swap in `jq -r '._id'` instead of the
`node -e` line if you have `jq` installed.)

## 2. Create rules (two action types)

**Rule A — `notify` on large orders**, pointed at
[webhook.site](https://webhook.site) or any URL you control so you can watch
the outbound call land:

```bash
curl -s -X POST http://localhost:3000/rules \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: $TENANT_ID" \
  -d '{
    "name": "Notify sales on big orders",
    "source": "generic",
    "eventType": "order.created",
    "conditions": [{ "field": "total", "operator": "greaterThan", "value": 500 }],
    "actions": [{ "type": "notify", "config": { "url": "https://webhook.site/<your-uuid>" } }]
  }' | tee /tmp/rule-notify.json
```

**Rule B — `crmUpdate`** on the same event type, no dollar condition, so both
rules match every `order.created` event:

```bash
curl -s -X POST http://localhost:3000/rules \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: $TENANT_ID" \
  -d '{
    "name": "Update CRM on every order",
    "source": "generic",
    "eventType": "order.created",
    "conditions": [],
    "actions": [{ "type": "crmUpdate", "config": { "endpoint": "https://webhook.site/<your-uuid>", "recordIdField": "orderId" } }]
  }' | tee /tmp/rule-crm.json
```

List rules to confirm both were created and see their `version`:

```bash
curl -s http://localhost:3000/rules -H "X-Tenant-Id: $TENANT_ID"
```

## 3. Send a webhook (happy path)

```bash
./scripts/send-webhook.sh "$TENANT_ID" acme-secret order.created '{"orderId":"1001","total":750}'
```

Expect `202 accepted` with a `WebhookEvent` id and a `correlationId`. Then
watch it turn into a job:

```bash
curl -s http://localhost:3000/jobs -H "X-Tenant-Id: $TENANT_ID"
```

Grab the job id from the response and poll it until both actions show
`succeeded`:

```bash
JOB_ID=<paste from above>
curl -s http://localhost:3000/jobs/$JOB_ID -H "X-Tenant-Id: $TENANT_ID"
```

Or just watch it on the dashboard at http://localhost:3001 — no polling
needed.

## 4. Prove exactly-once (duplicate delivery)

Same idempotency key sent twice — this is what platforms like Shopify do
when they don't get a fast 200:

```bash
KEY=order-1001-demo
IDEMPOTENCY_KEY=$KEY ./scripts/send-webhook.sh "$TENANT_ID" acme-secret order.created '{"orderId":"1001","total":750}'
# → 202 accepted

IDEMPOTENCY_KEY=$KEY ./scripts/send-webhook.sh "$TENANT_ID" acme-secret order.created '{"orderId":"1001","total":750}'
# → 200 duplicate — same correlationId, no new WebhookEvent, no new job
```

Confirm no second job was created:

```bash
curl -s http://localhost:3000/jobs -H "X-Tenant-Id: $TENANT_ID" | node -e \
  "const d=JSON.parse(require('fs').readFileSync(0));console.log(d.length)"
```

Run it before and after the duplicate send — the count should not move.

## 5. Prove spoofed requests are rejected

Same body, wrong secret — `WebhookSignatureGuard` rejects it before it
touches the database:

```bash
BODY='{"orderId":"spoofed","total":999}'
BAD_SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "wrong-secret" | sed 's/^.* //')

curl -s -i -X POST "http://localhost:3000/ingest/$TENANT_ID/generic" \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Signature: $BAD_SIG" \
  -H "X-Event-Type: order.created" \
  -H "X-Idempotency-Key: spoof-attempt-1" \
  -d "$BODY"
# → 401/403, no WebhookEvent created
```

Also try a malformed body (invalid JSON) and confirm it's rejected at the
HTTP layer rather than reaching a use-case.

## 6. Trigger an action failure and watch it dead-letter

Easiest deterministic failure: a rule whose `notify` action config is
missing `url` — `NotifyExecutor` fails every attempt with a clear error
instead of ever succeeding:

```bash
curl -s -X POST http://localhost:3000/rules \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: $TENANT_ID" \
  -d '{
    "name": "Broken notify (for demo)",
    "source": "generic",
    "eventType": "order.failing",
    "conditions": [],
    "actions": [{ "type": "notify", "config": {} }]
  }'

./scripts/send-webhook.sh "$TENANT_ID" acme-secret order.failing '{"orderId":"fail-1","total":1}'
```

It retries `JOB_MAX_ATTEMPTS` times (default 5) with exponential backoff
(`JOB_BACKOFF_MS`, default 2000ms base) — wait ~30s, then check:

```bash
curl -s http://localhost:3000/dead-letter -H "X-Tenant-Id: $TENANT_ID"
```

You'll see an entry with the exact error (`notify action config is missing
"url"`) and the `JobExecution`'s status will read `dead_letter`:

```bash
curl -s http://localhost:3000/jobs/<jobId> -H "X-Tenant-Id: $TENANT_ID"
```

## 7. Replay

Two ways to retry, both create a *new* `ActionAttempt` generation rather
than mutating history:

```bash
# replay the whole job (re-dispatches every non-succeeded action)
curl -s -X POST http://localhost:3000/jobs/<jobId>/replay \
  -H "X-Tenant-Id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{"triggeredBy":"demo-user"}'

# or reprocess just the dead-lettered entry directly
curl -s -X POST http://localhost:3000/dead-letter/<entryId>/reprocess \
  -H "X-Tenant-Id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{"triggeredBy":"demo-user"}'
```

It'll fail again immediately (config is still broken) — that's expected and
proves replay actually re-runs the action rather than faking success. To see
a replay *succeed*, first `PATCH` the rule's action config to add a valid
`url`, then replay:

```bash
curl -s -X PATCH http://localhost:3000/rules/<ruleId> \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: $TENANT_ID" \
  -d '{"actions":[{"type":"notify","config":{"url":"https://webhook.site/<your-uuid>"}}]}'

curl -s -X POST http://localhost:3000/jobs/<jobId>/replay \
  -H "X-Tenant-Id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{"triggeredBy":"demo-user"}'
```

Check the replay audit trail:

```bash
curl -s http://localhost:3000/jobs/<jobId>/replays -H "X-Tenant-Id: $TENANT_ID"
```

## 8. Crash the worker mid-job and recover

```bash
# send a webhook, then immediately kill the api container before the
# job finishes processing — BullMQ's lock renewal means a job that was
# actively being worked on when the process dies will be picked back up
# by stalled-job detection once a worker restarts.
./scripts/send-webhook.sh "$TENANT_ID" acme-secret order.created '{"orderId":"crash-test","total":600}'
docker compose kill api
docker compose up -d api

# give it a few seconds to reconnect, then confirm the job still reached
# a terminal state (not stuck, not silently dropped, not double-run):
curl -s http://localhost:3000/jobs -H "X-Tenant-Id: $TENANT_ID"
```

For a scripted, deterministic version of this (short stalled-job timeout,
asserted recovery) see `apps/api/test/worker-crash-recovery.e2e-spec.ts` —
that's the one to point at if asked "how do you know this actually works"
rather than "it looked fine when I clicked around."

## 9. Prove tenant isolation

```bash
curl -s -X POST http://localhost:3000/tenants \
  -H "Content-Type: application/json" \
  -d '{"name":"Globex","slug":"globex","webhookSecret":"globex-secret"}' | tee /tmp/tenant2.json
TENANT_ID_2=$(node -e "console.log(require('/tmp/tenant2.json')._id)")

# Acme's jobs, requested with Globex's tenant id — must come back empty,
# not filtered client-side.
curl -s http://localhost:3000/jobs -H "X-Tenant-Id: $TENANT_ID_2"

# and the reverse: try to fetch one of Acme's specific job ids while
# authenticated as Globex — must 404, not 200-with-someone-else's-data.
curl -s -i http://localhost:3000/jobs/<acmeJobId> -H "X-Tenant-Id: $TENANT_ID_2"
```

`apps/api/test/tenant-isolation.e2e-spec.ts` covers this from four angles
including repository methods that have no `tenantId` filter in their own
query code — the isolation is structural (`AsyncLocalStorage` + a Mongoose
plugin), not something every handler has to remember to apply.

## 10. Automated test suite

```bash
npm install
npm run test:e2e --workspace=apps/api   # real AppModule, mongodb-memory-server + real Redis
npm run build --workspace=apps/api
npm run lint --workspace=apps/api
```

## 11. Load test

```bash
node scripts/load-test.js "$TENANT_ID" acme-secret 500 20
# → p50/p90/p95/p99 latency on the ingest ack path
```

---

## Loom recording script

Target 5–10 minutes. Have two terminals open (one for curl, one for
`docker compose logs -f api`) and the dashboard at http://localhost:3001 in a
browser tab. Do the setup (tenant + rules) *before* you hit record — the
brief wants the reliability behaviors on camera, not tenant bootstrapping.

**Before recording — pre-flight (not recorded):**

```bash
docker compose up -d
# create tenant, save TENANT_ID
# create the notify + crmUpdate rules from section 2 above (use webhook.site
# so the outbound calls are visually verifiable in a third browser tab)
# create the broken "order.failing" rule from section 6, ready to fire on cue
```

**Start recording.**

1. **(0:00–0:30) One-line context.** "This is an async webhook automation
   engine — NestJS, BullMQ/Redis, MongoDB, multi-tenant. I'll walk through
   ingestion, dedup, crash recovery, and failure/replay."

2. **(0:30–1:30) Send a webhook, show fast ack + job appearing.**
   ```bash
   time ./scripts/send-webhook.sh "$TENANT_ID" acme-secret order.created '{"orderId":"loom-1","total":750}'
   ```
   Point out the response time (sub-second `202`) and that this returns
   *before* either action has run. Flip to the dashboard, show the new job
   in `pending`/`running`.

3. **(1:30–2:30) Show it complete.** Refresh the dashboard (or
   `curl /jobs/<id>`), show both the `notify` and `crmUpdate` attempts
   reach `succeeded`, and flip to the webhook.site tab to show the two
   outbound calls actually landed with the event payload.

4. **(2:30–3:30) Duplicate delivery.** Re-run the exact same command with a
   fixed `IDEMPOTENCY_KEY` twice on camera:
   ```bash
   KEY=loom-dup-demo
   IDEMPOTENCY_KEY=$KEY ./scripts/send-webhook.sh "$TENANT_ID" acme-secret order.created '{"orderId":"loom-2","total":750}'
   IDEMPOTENCY_KEY=$KEY ./scripts/send-webhook.sh "$TENANT_ID" acme-secret order.created '{"orderId":"loom-2","total":750}'
   ```
   Narrate the status flip from `202 accepted` to `200 duplicate`, and show
   the jobs list didn't grow.

5. **(3:30–5:00) Crash the worker mid-job.** Send a webhook, then
   immediately:
   ```bash
   docker compose kill api
   docker compose up -d api
   ```
   Narrate what's happening while it restarts (lock renewal / stalled-job
   detection, no custom heartbeat code), then show the job reached a
   terminal state after restart — not stuck, not duplicated.

6. **(5:00–6:30) Trigger a failure, show it in the UI, replay it.** Fire the
   broken `order.failing` rule:
   ```bash
   ./scripts/send-webhook.sh "$TENANT_ID" acme-secret order.failing '{"orderId":"loom-fail","total":1}'
   ```
   Either wait on camera through the retry backoff (fine, ~30s, narrate over
   it) or cut to it already dead-lettered. Show the dead-letter entry with
   its error message, then replay:
   ```bash
   curl -X POST http://localhost:3000/jobs/<jobId>/replay -H "X-Tenant-Id: $TENANT_ID" -d '{"triggeredBy":"loom-demo"}' -H "Content-Type: application/json"
   ```
   Show it fail again (config's still broken) to prove replay really
   re-executes rather than faking a success, or patch the rule's config
   first if you want to end on a green replay instead.

7. **(6:30–8:30) One decision you're proud of.** Pick one and actually open
   the file on screen while explaining it — options already documented in
   `docs/adr/`:
   - Why `FlowProducer` (parent job + one child per action) instead of one
     job looping over actions internally — [ADR 0002](adr/0002-retry-backoff-and-flowproducer.md).
   - Why idempotency is a compound `(tenantId, idempotencyKey)` unique index
     rather than an application-level check-then-insert —
     [ADR 0001](adr/0001-idempotency-strategy.md).
   - Why tenant isolation is `AsyncLocalStorage` + a Mongoose plugin rather
     than "remember to filter by tenantId in every query" —
     [ADR 0003](adr/0003-tenant-isolation-mechanism.md).

8. **(8:30–9:00) Close.** One sentence on the scaling answer in the README
   (where it breaks first, what you'd change first) — don't re-read it, just
   point at it.

**Stop recording.**
