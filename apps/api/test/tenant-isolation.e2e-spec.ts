process.env.NODE_ENV = 'test';
process.env.MONGODB_URI =
  'mongodb://127.0.0.1:27017/tenant-isolation-test-placeholder';
process.env.REDIS_HOST = '127.0.0.1';
process.env.WEBHOOK_DEFAULT_SECRET = 'test-secret';
process.env.SHOPIFY_WEBHOOK_SECRET = 'test-secret';

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { Model } from 'mongoose';
import configuration from '../src/config/configuration';
import { envValidationSchema } from '../src/config/env.validation';
import { CommonModule } from '../src/common/common.module';
import { AuditModule } from '../src/modules/audit/audit.module';
import { TenantsModule } from '../src/modules/tenants/tenants.module';
import { RulesModule } from '../src/modules/rules/interface/rules.module';
import { CorrelationIdInterceptor } from '../src/common/interceptors/correlation-id.interceptor';
import { TenantContextInterceptor } from '../src/common/interceptors/tenant-context.interceptor';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { runWithRequestContext } from '../src/common/context/tenant-context';
import {
  Rule,
  RuleDocument,
} from '../src/modules/rules/infrastructure/schemas/rule.schema';

/**
 * Proves tenant isolation is structural, not something an endpoint author
 * has to remember. None of RuleMongoRepository's queries include a
 * tenantId filter — findById() calls `this.ruleModel.findById(id)`, full
 * stop. The only thing scoping every query is tenantScopePlugin reading
 * the current tenant from AsyncLocalStorage. This suite deliberately
 * exercises that gap: it never patches the query code, only the tenant
 * making the request.
 *
 * Boots a trimmed app (Tenants + Rules only, real Mongo via
 * mongodb-memory-server, no Redis/BullMQ) since none of what's being
 * proven here touches the queue.
 */
describe('Tenant isolation (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let moduleFixture: TestingModule;

  // Starting the mongod binary + compiling the Nest module can take well
  // over Jest's default 5s hook timeout, especially cold — a timed-out
  // beforeAll still leaves the async work running in the background
  // (app stays undefined, Mongoose retries against a URI whose server
  // may since have been torn down), which is worse than just waiting.
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri();

    moduleFixture = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [configuration],
          validationSchema: envValidationSchema,
        }),
        MongooseModule.forRoot(mongod.getUri()),
        CommonModule,
        AuditModule,
        TenantsModule,
        RulesModule,
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(
      new CorrelationIdInterceptor(),
      new TenantContextInterceptor(),
    );
    await app.init();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await mongod?.stop();
  }, 30_000);

  async function createTenant(slug: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/tenants')
      .send({ name: slug, slug });
    expect(res.status).toBe(201);
    return (res.body as { _id: string })._id;
  }

  it("never returns another tenant's rule by id, even though the repository query has no tenantId filter", async () => {
    const tenantAId = await createTenant(`tenant-a-${Date.now()}`);
    const tenantBId = await createTenant(`tenant-b-${Date.now()}`);

    const createRes = await request(app.getHttpServer())
      .post('/rules')
      .set('X-Tenant-Id', tenantAId)
      .send({
        name: 'Secret Rule',
        source: 'generic',
        eventType: 'order.created',
        conditions: [],
        actions: [{ type: 'notify', config: { url: 'http://example.com' } }],
      });
    expect(createRes.status).toBe(201);
    const ruleId = (createRes.body as { id: string }).id;

    const ownRead = await request(app.getHttpServer())
      .get(`/rules/${ruleId}`)
      .set('X-Tenant-Id', tenantAId);
    expect(ownRead.status).toBe(200);
    expect((ownRead.body as { id: string }).id).toBe(ruleId);

    // Same rule id, different tenant header — 404, not the rule, not a
    // generic error. Tenant B is never told the rule exists at all.
    const crossTenantRead = await request(app.getHttpServer())
      .get(`/rules/${ruleId}`)
      .set('X-Tenant-Id', tenantBId);
    expect(crossTenantRead.status).toBe(404);
  });

  it("excludes another tenant's rows from an unfiltered list, in both directions", async () => {
    const tenantAId = await createTenant(`tenant-a-${Date.now()}`);
    const tenantBId = await createTenant(`tenant-b-${Date.now()}`);

    const ruleA = await request(app.getHttpServer())
      .post('/rules')
      .set('X-Tenant-Id', tenantAId)
      .send({
        name: 'Rule A',
        source: 'generic',
        eventType: 'x',
        conditions: [],
        actions: [],
      });

    const listB = await request(app.getHttpServer())
      .get('/rules')
      .set('X-Tenant-Id', tenantBId);
    expect(listB.status).toBe(200);
    expect(listB.body).toHaveLength(0);

    const listA = await request(app.getHttpServer())
      .get('/rules')
      .set('X-Tenant-Id', tenantAId);
    expect((listA.body as { id: string }[]).map((r) => r.id)).toContain(
      (ruleA.body as { id: string }).id,
    );
  });

  it("fails closed — throws rather than returning every tenant's data — when a query runs with no tenant context at all", async () => {
    const ruleModel = moduleFixture.get<Model<RuleDocument>>(
      getModelToken(Rule.name),
    );

    // No runWithRequestContext() wrapping this call: simulates code that
    // forgot to go through TenantContextInterceptor entirely (e.g. a
    // background script, or a bug in a future endpoint). The plugin's
    // pre-find hook calls getCurrentTenantId(), which throws when there is
    // no AsyncLocalStorage store — it does not fall back to "no filter".
    await expect(ruleModel.find().exec()).rejects.toThrow(/tenant context/i);
  });

  it('blocks a save whose document tenantId does not match the active request context', async () => {
    const tenantAId = await createTenant(`tenant-a-${Date.now()}`);
    const tenantBId = await createTenant(`tenant-b-${Date.now()}`);
    const ruleModel = moduleFixture.get<Model<RuleDocument>>(
      getModelToken(Rule.name),
    );

    const ruleADoc = await runWithRequestContext(
      { tenantId: tenantAId, correlationId: 'test' },
      () =>
        ruleModel.create({
          name: 'A',
          source: 'generic',
          eventType: 'x',
          conditions: [],
          actions: [],
        }),
    );

    // Fetch it back under tenant A (legitimate), then attempt to save it
    // while the ambient context has been switched to tenant B — this is
    // the cross-tenant write tenantScopePlugin's pre('save') hook exists
    // to catch.
    await expect(
      runWithRequestContext(
        { tenantId: tenantBId, correlationId: 'test' },
        async () => {
          ruleADoc.name = 'tampered';
          await ruleADoc.save();
        },
      ),
    ).rejects.toThrow(/cross-tenant/i);
  });
});
