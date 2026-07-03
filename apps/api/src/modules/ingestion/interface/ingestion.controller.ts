import {
  Body,
  Controller,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { WebhookSignatureGuard } from '../../../common/guards/webhook-signature.guard';
import type { RawBodyRequest } from '../../../common/guards/webhook-signature.guard';
import { normalizeHeaders } from '../../../common/utils/normalize-headers';
import { getCurrentTenantId } from '../../../common/context/tenant-context';
import {
  getCurrentCorrelationId,
  setCurrentCorrelationId,
} from '../../../common/context/correlation-id';
import { IdempotencyPipe } from '../../../common/pipes/idempotency.pipe';
import { WebhookAdapterRegistry } from '../infrastructure/adapters/webhook-adapter.registry';
import { IngestWebhookUseCase } from '../application/use-cases/ingest-webhook.use-case';

/**
 * POST /ingest/:tenantId/:source — the URL a tenant configures on the
 * source platform (e.g. their Shopify webhook settings) encodes both the
 * tenant and the source, since third-party platforms cannot be made to
 * send our internal auth headers. Guards run in array order:
 * ThrottlerGuard rejects a flood by IP before it costs a Mongo tenant
 * lookup; TenantGuard resolves/validates the tenant from :tenantId;
 * WebhookSignatureGuard then verifies the signature using that tenant's
 * secret before this handler runs at all — spoofed/malformed requests
 * never reach here, let alone the database.
 */
@Controller('ingest')
export class IngestionController {
  constructor(
    private readonly adapterRegistry: WebhookAdapterRegistry,
    private readonly ingestWebhookUseCase: IngestWebhookUseCase,
    private readonly idempotencyPipe: IdempotencyPipe,
  ) {}

  @Post(':tenantId/:source')
  @UseGuards(ThrottlerGuard, TenantGuard, WebhookSignatureGuard)
  async ingest(
    @Param('source') source: string,
    @Body() payload: Record<string, unknown> | undefined,
    @Req() request: RawBodyRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const headers = normalizeHeaders(request.headers);
    const rawBody =
      request.rawBody ?? Buffer.from(JSON.stringify(payload ?? {}));
    const adapter = this.adapterRegistry.get(source);
    const body = payload ?? {};

    // Prefer the source platform's own delivery id as the correlation id
    // (when it has one) over the generic per-request id already resolved
    // by CorrelationIdInterceptor — see setCurrentCorrelationId's doc.
    const sourceCorrelationId = adapter.resolveCorrelationId(headers);
    if (sourceCorrelationId) {
      setCurrentCorrelationId(sourceCorrelationId);
    }
    const correlationId =
      getCurrentCorrelationId() ?? sourceCorrelationId ?? '';

    const idempotencyKey = this.idempotencyPipe.transform(
      adapter.resolveIdempotencyKey(headers, rawBody),
      {
        type: 'custom',
      },
    );

    const result = await this.ingestWebhookUseCase.execute({
      tenantId: getCurrentTenantId(),
      source,
      eventType: adapter.extractEventType(headers, body),
      idempotencyKey,
      correlationId,
      payload: body,
      headers,
    });

    if (result.status === 'duplicate') {
      response.status(200);
      return { status: 'duplicate', correlationId };
    }

    response.status(202);
    return { status: 'accepted', id: result.event.id, correlationId };
  }
}
