import { createHmac } from 'node:crypto';
import request from 'supertest';
import { bootstrapTestApp, TestApp } from './support/bootstrap-app';
import { waitFor } from './support/wait-for';
import {
  startTestHttpServer,
  TestHttpServer,
} from './support/test-http-server';

function sign(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

interface JobStatusResponse {
  id: string;
  correlationId: string;
  status: string;
  actions: {
    id: string;
    actionType: string;
    status: string;
    attemptNumber: number;
    error?: string;
  }[];
}

/**
 * A rule with two actions where one succeeds and one is permanently
 * misconfigured — the "Partial failure visibility" bullet from the brief.
 * The failing action's config is missing "url" so NotifyExecutor fails
 * deterministically on every attempt (no flakiness, no need for a second
 * test server standing in for an unreachable host).
 */
describe('Partial action failure (e2e)', () => {
  let testApp: TestApp;
  let successServer: TestHttpServer;

  beforeAll(async () => {
    testApp = await bootstrapTestApp();
    successServer = await startTestHttpServer(() => ({
      status: 200,
      body: { ok: true },
    }));
  }, 60_000);

  afterAll(async () => {
    await successServer.close();
    await testApp.close();
  }, 30_000);

  async function createTenant(webhookSecret: string): Promise<string> {
    const slug = `tenant-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const res = await request(testApp.app.getHttpServer())
      .post('/tenants')
      .send({ name: slug, slug, webhookSecret });
    expect(res.status).toBe(201);
    return (res.body as { _id: string })._id;
  }

  async function findJobByCorrelationId(
    tenantId: string,
    correlationId: string,
  ): Promise<JobStatusResponse> {
    const list = await request(testApp.app.getHttpServer())
      .get('/jobs')
      .set('X-Tenant-Id', tenantId);
    const match = (list.body as { id: string; correlationId: string }[]).find(
      (job) => job.correlationId === correlationId,
    );
    if (!match) {
      return undefined as unknown as JobStatusResponse;
    }
    const detail = await request(testApp.app.getHttpServer())
      .get(`/jobs/${match.id}`)
      .set('X-Tenant-Id', tenantId);
    return detail.body as JobStatusResponse;
  }

  it('reports one succeeded and one dead-lettered action on the same job, instead of an all-or-nothing outcome', async () => {
    const secret = 'partial-failure-secret';
    const tenantId = await createTenant(secret);

    const ruleRes = await request(testApp.app.getHttpServer())
      .post('/rules')
      .set('X-Tenant-Id', tenantId)
      .send({
        name: 'Two-action rule',
        source: 'generic',
        eventType: 'order.created',
        conditions: [],
        actions: [
          { type: 'notify', config: { url: `${successServer.url}/notify` } },
          { type: 'notify', config: {} }, // missing "url" — fails every attempt
        ],
      });
    expect(ruleRes.status).toBe(201);

    const body = JSON.stringify({ orderId: '5001', total: 250 });
    const ingestRes = await request(testApp.app.getHttpServer())
      .post(`/ingest/${tenantId}/generic`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Signature', sign(body, secret))
      .set('X-Event-Type', 'order.created')
      .set('X-Idempotency-Key', 'order-5001')
      .send(body);
    expect(ingestRes.status).toBe(202);
    const correlationId = (ingestRes.body as { correlationId: string })
      .correlationId;

    const job = await waitFor(
      async () => {
        const current = await findJobByCorrelationId(tenantId, correlationId);
        return current && current.status === 'dead_letter'
          ? current
          : undefined;
      },
      {
        timeoutMs: 20_000,
        description: 'job to reach dead_letter with one succeeded action',
      },
    );

    expect(job.actions).toHaveLength(2);

    const succeeded = job.actions.find((a) => a.status === 'succeeded');
    const deadLettered = job.actions.find((a) => a.status === 'dead_letter');
    expect(succeeded).toBeDefined();
    expect(deadLettered).toBeDefined();
    expect(deadLettered?.error).toMatch(/missing "url"/);

    expect(successServer.requestCount('/notify')).toBeGreaterThanOrEqual(1);

    const dlqRes = await request(testApp.app.getHttpServer())
      .get('/dead-letter')
      .set('X-Tenant-Id', tenantId);
    expect(dlqRes.status).toBe(200);
    const entry = (
      dlqRes.body as { actionAttemptId: string; jobExecutionId: string }[]
    ).find((e) => e.actionAttemptId === deadLettered?.id);
    expect(entry).toBeDefined();
    expect(entry?.jobExecutionId).toBe(job.id);
  });
});
