import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { getCurrentTenantId } from '../context/tenant-context';

/**
 * Reads tenant id from the AsyncLocalStorage context (populated by
 * TenantContextInterceptor after TenantGuard resolves it), not from the raw
 * request object. Handlers never see a header value directly.
 */
export const CurrentTenant = createParamDecorator(
  (_data: unknown, _ctx: ExecutionContext): string => {
    return getCurrentTenantId();
  },
);
