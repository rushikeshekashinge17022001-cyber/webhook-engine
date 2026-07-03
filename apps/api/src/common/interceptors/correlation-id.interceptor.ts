import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import {
  CORRELATION_ID_HEADER,
  resolveCorrelationId,
} from '../context/correlation-id';

export interface CorrelationTaggedRequest extends Request {
  correlationId?: string;
}

/**
 * Registered outermost (first) among the two context interceptors: resolves
 * the correlation id before TenantContextInterceptor seeds the shared
 * AsyncLocalStorage store, and echoes it back on the response so a caller
 * can trace their own request without reading logs.
 */
@Injectable()
export class CorrelationIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<CorrelationTaggedRequest>();
    const response = context.switchToHttp().getResponse<Response>();

    const correlationId = resolveCorrelationId(
      request.headers[CORRELATION_ID_HEADER],
    );
    request.correlationId = correlationId;
    response.setHeader(CORRELATION_ID_HEADER, correlationId);

    return next.handle();
  }
}
