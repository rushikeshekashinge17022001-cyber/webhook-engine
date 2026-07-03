import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { getCurrentCorrelationId } from '../context/correlation-id';
import { CORRELATION_ID_HEADER } from '../context/correlation-id';

/**
 * Every error response carries the correlation id, whether or not the
 * request made it far enough to enter the AsyncLocalStorage context — so a
 * tenant reporting "request X failed" can always be traced, including for
 * guard rejections that happen before TenantContextInterceptor runs.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const body = isHttpException
      ? exception.getResponse()
      : { message: 'Internal server error' };
    const correlationId =
      getCurrentCorrelationId() ??
      (request.headers[CORRELATION_ID_HEADER] as string | undefined);

    if (!isHttpException) {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
        undefined,
        correlationId,
      );
    }

    response.status(status).json({
      statusCode: status,
      correlationId,
      path: request.url,
      timestamp: new Date().toISOString(),
      ...(typeof body === 'string'
        ? { message: body }
        : (body as Record<string, unknown>)),
    });
  }
}
