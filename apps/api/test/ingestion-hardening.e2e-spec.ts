import { createHmac } from 'node:crypto';
import request from 'supertest';
import { bootstrapTestApp, TestApp } from './support/bootstrap-app';

function sign(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

/**
 * The "future-proof" additions from ADR 0005 — rate limiting and a bounded
 * request body size — on top of the exactly-once/spoofed-rejection
 * behavior already covered by ingestion.e2e-spec.ts. Uses a small,
 * test-only rate limit and body size (set before bootstrapTestApp, which
 * snapshots them into ConfigModule) so the test runs in milliseconds
 * instead of needing to actually send 300+ requests or megabytes of data.
 */
describe('Ingestion hardening (e2e)', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    process.env.INGEST_RATE_LIMIT_MAX = '3';
    process.env.INGEST_RATE_LIMIT_TTL_MS = '60000';
    process.env.MAX_WEBHOOK_BODY_SIZE = '1kb';
    testApp = await bootstrapTestApp();
  }, 60_000);

  afterAll(async () => {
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

  it('rejects a request body over the configured size limit before it reaches any guard', async () => {
    const tenantId = await createTenant('size-limit-secret');
    // MAX_WEBHOOK_BODY_SIZE=1kb — 2000 bytes of padding comfortably exceeds it.
    const oversizedBody = JSON.stringify({ padding: 'x'.repeat(2000) });

    const res = await request(testApp.app.getHttpServer())
      .post(`/ingest/${tenantId}/generic`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Signature', 'irrelevant-body-parser-rejects-first')
      .send(oversizedBody);

    expect(res.status).toBe(413);
  });

  it('rate-limits ingest requests past the configured per-IP threshold', async () => {
    const secret = 'rate-limit-secret';
    const tenantId = await createTenant(secret);

    // INGEST_RATE_LIMIT_MAX=3 — the first 3 requests (each a distinct event,
    // so none are idempotency duplicates) should be accepted; the 4th, still
    // within the same window, should be throttled.
    for (let i = 0; i < 3; i++) {
      const body = JSON.stringify({ orderId: `rate-${i}` });
      const res = await request(testApp.app.getHttpServer())
        .post(`/ingest/${tenantId}/generic`)
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Signature', sign(body, secret))
        .set('X-Idempotency-Key', `rate-${i}`)
        .send(body);
      expect(res.status).toBe(202);
    }

    const body = JSON.stringify({ orderId: 'rate-3' });
    const throttled = await request(testApp.app.getHttpServer())
      .post(`/ingest/${tenantId}/generic`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Signature', sign(body, secret))
      .set('X-Idempotency-Key', 'rate-3')
      .send(body);

    expect(throttled.status).toBe(429);
  });
});
