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
 * Dead-letters an action against a flaky endpoint, then proves replay
 * recovers it — the "Replay / reprocessing" bullet from the brief. The test
 * env's JOB_MAX_ATTEMPTS=2 (see bootstrap-app.ts) means the endpoint only
 * needs to fail the first two requests to guarantee dead-lettering before
 * recovering on request three, which replay's fresh attempt counter reaches.
 */
describe('Replay (e2e)', () => {
  let testApp: TestApp;
  let flakyServer: TestHttpServer;

  beforeAll(async () => {
    testApp = await bootstrapTestApp();
    flakyServer = await startTestHttpServer((_path, requestNumber) =>
      requestNumber <= 2
        ? { status: 500, body: { ok: false } }
        : { status: 200, body: { ok: true } },
    );
  }, 60_000);

  afterAll(async () => {
    await flakyServer.close();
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

  it('recovers a dead-lettered action to completed via replay, and records the replay in the audit trail', async () => {
    const secret = 'replay-secret';
    const tenantId = await createTenant(secret);

    const ruleRes = await request(testApp.app.getHttpServer())
      .post('/rules')
      .set('X-Tenant-Id', tenantId)
      .send({
        name: 'Flaky endpoint rule',
        source: 'generic',
        eventType: 'order.created',
        conditions: [],
        actions: [
          { type: 'notify', config: { url: `${flakyServer.url}/notify` } },
        ],
      });
    expect(ruleRes.status).toBe(201);

    const body = JSON.stringify({ orderId: '7001', total: 100 });
    const ingestRes = await request(testApp.app.getHttpServer())
      .post(`/ingest/${tenantId}/generic`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Signature', sign(body, secret))
      .set('X-Event-Type', 'order.created')
      .set('X-Idempotency-Key', 'order-7001')
      .send(body);
    expect(ingestRes.status).toBe(202);
    const correlationId = (ingestRes.body as { correlationId: string })
      .correlationId;

    const deadLetteredJob = await waitFor(
      async () => {
        const current = await findJobByCorrelationId(tenantId, correlationId);
        return current && current.status === 'dead_letter'
          ? current
          : undefined;
      },
      {
        timeoutMs: 20_000,
        description: 'job to dead-letter after exhausting retries',
      },
    );
    expect(flakyServer.requestCount('/notify')).toBe(2);

    const replayRes = await request(testApp.app.getHttpServer())
      .post(`/jobs/${deadLetteredJob.id}/replay`)
      .set('X-Tenant-Id', tenantId)
      .send({ triggeredBy: 'test-operator' });
    expect(replayRes.status).toBe(201);
    expect((replayRes.body as { status: string }).status).toBe('pending');

    const completedJob = await waitFor(
      async () => {
        const detail = await request(testApp.app.getHttpServer())
          .get(`/jobs/${deadLetteredJob.id}`)
          .set('X-Tenant-Id', tenantId);
        const current = detail.body as JobStatusResponse;
        return current.status === 'completed' ? current : undefined;
      },
      {
        timeoutMs: 20_000,
        description: 'job to reach completed after replay recovers the action',
      },
    );

    expect(flakyServer.requestCount('/notify')).toBe(3);
    const recovered = completedJob.actions.find(
      (a) => a.status === 'succeeded',
    );
    expect(recovered).toBeDefined();
    expect(recovered?.attemptNumber).toBeGreaterThan(
      deadLetteredJob.actions.find((a) => a.status === 'dead_letter')
        ?.attemptNumber ?? 0,
    );

    const replaysRes = await request(testApp.app.getHttpServer())
      .get(`/jobs/${deadLetteredJob.id}/replays`)
      .set('X-Tenant-Id', tenantId);
    expect(replaysRes.status).toBe(200);
    const replays = replaysRes.body as {
      triggeredBy: string;
      jobExecutionId: string;
    }[];
    expect(replays).toHaveLength(1);
    expect(replays[0].triggeredBy).toBe('test-operator');
    expect(replays[0].jobExecutionId).toBe(deadLetteredJob.id);
  });
});
