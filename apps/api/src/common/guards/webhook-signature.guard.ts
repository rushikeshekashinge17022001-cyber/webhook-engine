import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../../config/configuration';
import { WebhookAdapterRegistry } from '../../modules/ingestion/infrastructure/adapters/webhook-adapter.registry';
import { normalizeHeaders } from '../utils/normalize-headers';
import { TenantScopedRequest } from './tenant.guard';

export interface RawBodyRequest extends TenantScopedRequest {
  rawBody?: Buffer;
}

/**
 * Verifies the inbound webhook's signature before the payload reaches a
 * controller method or touches the database. Must run after TenantGuard
 * (needs request.tenant for a per-tenant secret) — order in
 * @UseGuards(TenantGuard, WebhookSignatureGuard) matters, guards run in
 * array order.
 */
@Injectable()
export class WebhookSignatureGuard implements CanActivate {
  constructor(
    private readonly adapterRegistry: WebhookAdapterRegistry,
    private readonly configService: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RawBodyRequest>();
    const source = String(request.params?.source ?? '');
    const adapter = this.adapterRegistry.get(source);

    const rawBody = request.rawBody;
    if (!rawBody || rawBody.length === 0) {
      throw new ForbiddenException('Missing request body');
    }

    const secret = this.resolveSecret(source, request);
    const headers = normalizeHeaders(request.headers);

    if (!adapter.verifySignature(rawBody, headers, secret)) {
      throw new ForbiddenException('Invalid webhook signature');
    }

    return true;
  }

  private resolveSecret(source: string, request: RawBodyRequest): string {
    if (request.tenant?.webhookSecret) {
      return request.tenant.webhookSecret;
    }
    const app = this.configService.get<AppConfig>('app');
    const fallback =
      source === 'shopify'
        ? app?.webhook.shopifySecret
        : app?.webhook.defaultSecret;
    return fallback ?? '';
  }
}
