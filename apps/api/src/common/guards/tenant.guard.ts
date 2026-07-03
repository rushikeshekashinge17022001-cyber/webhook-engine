import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { TenantsService } from '../../modules/tenants/tenants.service';
import { TenantDocument } from '../../modules/tenants/schemas/tenant.schema';

export const TENANT_ID_HEADER = 'x-tenant-id';

export interface TenantScopedRequest extends Request {
  tenantId?: string;
  tenant?: TenantDocument;
}

/**
 * "Login as tenant X" stub per the brief (full auth is explicitly out of
 * scope). Resolves the tenant either from a `:tenantId` route param (public
 * webhook ingestion URLs — a third-party platform can't send our custom
 * headers, so the tenant has to be encoded in the URL it's configured to
 * call) or an `x-tenant-id` header (internal/dashboard-facing endpoints),
 * confirms it exists and is active, and attaches both the id and the full
 * document to the request. TenantContextInterceptor then seeds the
 * AsyncLocalStorage context from request.tenantId; the plugin
 * (tenant-scope.plugin.ts) is what makes isolation hold even if a future
 * endpoint forgets to check.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly tenantsService: TenantsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<TenantScopedRequest>();
    const rawTenantId =
      request.params?.tenantId ?? request.headers[TENANT_ID_HEADER];

    if (typeof rawTenantId !== 'string' || rawTenantId.trim().length === 0) {
      throw new UnauthorizedException(
        `Missing tenant: provide a :tenantId route param or ${TENANT_ID_HEADER} header`,
      );
    }

    const tenant = await this.tenantsService.findActiveById(rawTenantId.trim());
    if (!tenant) {
      throw new NotFoundException('Unknown or inactive tenant');
    }

    request.tenantId = tenant.id;
    request.tenant = tenant;
    return true;
  }
}
