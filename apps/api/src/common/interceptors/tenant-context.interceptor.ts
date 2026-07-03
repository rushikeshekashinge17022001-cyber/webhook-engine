import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { generateCorrelationId } from '../context/correlation-id';
import { runWithRequestContext } from '../context/tenant-context';
import { CorrelationTaggedRequest } from './correlation-id.interceptor';
import { TenantScopedRequest } from '../guards/tenant.guard';

type ContextualRequest = TenantScopedRequest & CorrelationTaggedRequest;

/**
 * Must run after TenantGuard (guards execute before interceptors in Nest's
 * pipeline, so request.tenantId is already resolved by the time this runs)
 * and after CorrelationIdInterceptor. Wraps the remainder of the request —
 * handler, use-cases, repositories, the Mongoose plugin — in one
 * AsyncLocalStorage.run() call. Node propagates that context through
 * async/await and RxJS's internal scheduling for the life of the request,
 * which is what lets tenant-scope.plugin.ts read the tenant id without it
 * being passed as a parameter.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<ContextualRequest>();
    const tenantId = request.tenantId ?? '';
    const correlationId = request.correlationId ?? generateCorrelationId();

    return runWithRequestContext({ tenantId, correlationId }, () =>
      next.handle(),
    );
  }
}
