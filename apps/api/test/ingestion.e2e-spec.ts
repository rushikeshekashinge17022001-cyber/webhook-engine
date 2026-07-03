import { createHmac } from 'node:crypto';
import request from 'supertest';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { bootstrapTestApp, TestApp } from './support/bootstrap-app';
import { runWithRequestContext } from '../src/common/context/tenant-context';
import {
  WebhookEvent,
  WebhookEventDocument,
} from '../src/modules/ingestion/infrastructure/schemas/webhook-event.schema';

function sign(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

/**
 * Exactly-once ingestion and spoofed-request rejection — the two "Reliable
 * ingestion" bullets from the brief. Boots the real app end to end
 * (see bootstrap-app.ts) rather than hitting the repository directly, since
 * what's under test is the whole chain: signature guard -> idempotency
 * pipe -> unique-index-backed create().
 */
describe('Ingestion (e2e)', () => {
  let testApp: TestApp;

  beforeAll(async () => {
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

  async function countWebhookEvents(
    tenantId: string,
    idempotencyKey: string,
  ): Promise<number> {
    const model = testApp.moduleFixture.get<Model<WebhookEventDocument>>(
      getModelToken(WebhookEvent.name),
    );
    return runWithRequestContext(
      { tenantId, correlationId: 'test' },
      async () => model.countDocuments({ idempotencyKey }),
    );
  }

  it('acks fast on first delivery, and an exact resend is a no-op duplicate — not a second WebhookEvent', async () => {
    const secret = 'tenant-a-secret';
    const tenantId = await createTenant(secret);
    const body = JSON.stringify({ orderId: '9001', total: 500 });
    const signature = sign(body, secret);

    const first = await request(testApp.app.getHttpServer())
      .post(`/ingest/${tenantId}/generic`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Signature', signature)
      .set('X-Idempotency-Key', 'order-9001')
      .send(body);
    expect(first.status).toBe(202);
    expect((first.body as { status: string }).status).toBe('accepted');
    expect(first.headers['x-correlation-id']).toBeDefined();

    const resend = await request(testApp.app.getHttpServer())
      .post(`/ingest/${tenantId}/generic`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Signature', signature)
      .set('X-Idempotency-Key', 'order-9001')
      .send(body);
    expect(resend.status).toBe(200);
    expect((resend.body as { status: string }).status).toBe('duplicate');

    expect(await countWebhookEvents(tenantId, 'order-9001')).toBe(1);
  });

  it('rejects a forged signature with 403 before anything is written to the database', async () => {
    const tenantId = await createTenant('tenant-b-secret');
    const body = JSON.stringify({ orderId: '9002', total: 500 });

    const res = await request(testApp.app.getHttpServer())
      .post(`/ingest/${tenantId}/generic`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Signature', '0'.repeat(64))
      .set('X-Idempotency-Key', 'order-9002')
      .send(body);

    expect(res.status).toBe(403);
    expect(await countWebhookEvents(tenantId, 'order-9002')).toBe(0);
  });

  it('rejects an unknown tenant with 404, independent of signature validity', async () => {
    const res = await request(testApp.app.getHttpServer())
      .post('/ingest/000000000000000000000000/generic')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ orderId: '9003' }));

    expect(res.status).toBe(404);
  });
});
