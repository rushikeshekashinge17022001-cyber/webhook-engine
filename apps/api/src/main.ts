import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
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
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });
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
