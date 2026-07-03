import { ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { CorrelationIdInterceptor } from '../../src/common/interceptors/correlation-id.interceptor';
import { TenantContextInterceptor } from '../../src/common/interceptors/tenant-context.interceptor';

export interface TestApp {
  app: NestExpressApplication;
  moduleFixture: TestingModule;
  mongod: MongoMemoryServer;
  close: () => Promise<void>;
}

/**
 * Boots the real AppModule end to end (ingestion, rules, jobs, actions —
 * everything wired exactly as main.ts wires it) against mongodb-memory-server
 * and a real Redis. Env vars default to short retry/backoff so tests that
 * exercise dead-lettering don't wait on production timing; override before
 * calling this if a test needs different values.
 *
 * Requires a real Redis reachable at REDIS_HOST/REDIS_PORT — defaults match
 * docker-compose's host-side mapping (`docker compose up -d redis` first).
 */
export async function bootstrapTestApp(): Promise<TestApp> {
  process.env.NODE_ENV = process.env.NODE_ENV ?? 'test';
  process.env.REDIS_HOST = process.env.REDIS_HOST ?? '127.0.0.1';
  process.env.REDIS_PORT = process.env.REDIS_PORT ?? '16379';
  process.env.WEBHOOK_DEFAULT_SECRET =
    process.env.WEBHOOK_DEFAULT_SECRET ?? 'test-secret';
  process.env.SHOPIFY_WEBHOOK_SECRET =
    process.env.SHOPIFY_WEBHOOK_SECRET ?? 'test-secret';
  process.env.JOB_MAX_ATTEMPTS = process.env.JOB_MAX_ATTEMPTS ?? '2';
  process.env.JOB_BACKOFF_MS = process.env.JOB_BACKOFF_MS ?? '100';

  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();

  // require(), not a static import: AppModule's class decorator evaluates
  // ConfigModule.forRoot() (Joi validation + config snapshot) the instant the
  // module is loaded. A static import would be hoisted above the env var
  // assignments above, so validation would run against an empty process.env.
  // (A dynamic `import()` would defer correctly too, but ts-jest leaves it as
  // a native ESM import, which Node's CJS-mode Jest VM rejects without
  // --experimental-vm-modules — require() is evaluated in place instead.)

  const appModuleExports =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('../../src/app.module') as typeof import('../../src/app.module');
  const { AppModule } = appModuleExports;

  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication<NestExpressApplication>({
    rawBody: true,
    bodyParser: false,
  });
  const maxBodySize = process.env.MAX_WEBHOOK_BODY_SIZE ?? '2mb';
  app.useBodyParser('json', { limit: maxBodySize });
  app.useBodyParser('urlencoded', { limit: maxBodySize, extended: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(
    new CorrelationIdInterceptor(),
    new TenantContextInterceptor(),
  );
  await app.init();

  return {
    app,
    moduleFixture,
    mongod,
    close: async () => {
      await app.close();
      await mongod.stop();
    },
  };
}
