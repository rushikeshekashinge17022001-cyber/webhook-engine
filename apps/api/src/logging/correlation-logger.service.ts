import { Injectable, LoggerService } from '@nestjs/common';
import pino, { Logger as PinoLogger } from 'pino';
import { getRequestContext } from '../common/context/tenant-context';

/**
 * Every log line carries correlationId (and tenantId, when set) pulled from
 * the AsyncLocalStorage context — no need to pass them into each call site.
 * This is what lets a single correlation id trace one event end-to-end
 * across ingestion, queue, worker, and actions in the logs.
 */
@Injectable()
export class CorrelationLoggerService implements LoggerService {
  private readonly logger: PinoLogger;

  constructor() {
    this.logger = pino({
      level: process.env.LOG_LEVEL ?? 'info',
      transport:
        process.env.NODE_ENV !== 'production'
          ? { target: 'pino-pretty', options: { colorize: true } }
          : undefined,
    });
  }

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.logger.info(this.context(), this.stringify(message, optionalParams));
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.logger.error(this.context(), this.stringify(message, optionalParams));
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.logger.warn(this.context(), this.stringify(message, optionalParams));
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.logger.debug(this.context(), this.stringify(message, optionalParams));
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.logger.trace(this.context(), this.stringify(message, optionalParams));
  }

  private context(): Record<string, string> {
    const ctx = getRequestContext();
    const out: Record<string, string> = {};
    if (ctx?.correlationId) out.correlationId = ctx.correlationId;
    if (ctx?.tenantId) out.tenantId = ctx.tenantId;
    return out;
  }

  private stringify(message: unknown, optionalParams: unknown[]): string {
    return [message, ...optionalParams]
      .filter((p) => p !== undefined)
      .map((p) => (typeof p === 'string' ? p : JSON.stringify(p)))
      .join(' ');
  }
}
