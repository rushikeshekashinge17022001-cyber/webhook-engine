import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { CorrelationIdInterceptor } from './common/interceptors/correlation-id.interceptor';
import { TenantContextInterceptor } from './common/interceptors/tenant-context.interceptor';
import { CorrelationLoggerService } from './logging/correlation-logger.service';

async function bootstrap() {
  // rawBody: true populates request.rawBody (the exact bytes received)
  // alongside the normally-parsed request.body — HMAC signature
  // verification (webhook-signature.guard.ts) must hash the raw bytes,
  // since re-serializing the parsed JSON is not guaranteed to reproduce
  // what the sender actually signed (key order, whitespace, etc.).
  //
  // bodyParser: false here, with useBodyParser called explicitly below,
  // because Nest's default body-parser middleware has no configured size
  // cap beyond express's own default (100kb) — too small for some real
  // webhook payloads, and not an intentional choice either way. An
  // unbounded/mismatched limit is a DoS surface on a public endpoint:
  // request bodies are buffered into memory before any guard (including
  // the signature check) ever runs.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
    bodyParser: false,
  });
  const maxBodySize = process.env.MAX_WEBHOOK_BODY_SIZE ?? '2mb';
  app.useBodyParser('json', { limit: maxBodySize });
  app.useBodyParser('urlencoded', { limit: maxBodySize, extended: true });
  app.useLogger(app.get(CorrelationLoggerService));

  app.use(helmet());
  app.use(compression());
  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:3001',
  });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
  // Order matters: correlation id must be resolved before the tenant context
  // interceptor wraps the rest of the request in AsyncLocalStorage.run().
  app.useGlobalInterceptors(
    new CorrelationIdInterceptor(),
    new TenantContextInterceptor(),
  );

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
