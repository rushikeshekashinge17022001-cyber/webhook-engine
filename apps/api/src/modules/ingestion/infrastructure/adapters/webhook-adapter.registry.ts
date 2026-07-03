import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { WebhookSourceAdapter } from './webhook-source-adapter.interface';

export const WEBHOOK_SOURCE_ADAPTER = Symbol('WEBHOOK_SOURCE_ADAPTER');

/**
 * Same registry/strategy shape used for RuleOperatorRegistry (Phase 4) and
 * ActionExecutorRegistry (Phase 5): every WebhookSourceAdapter is collected
 * behind one token, keyed by its own `source`. NestJS has no Angular-style
 * `multi: true` provider, so the token is populated by a useFactory in
 * ingestion.module.ts that lists each adapter explicitly — adding a source
 * means adding one class + one line in that factory's array. The guard and
 * controller that consume this registry never change either way.
 */
@Injectable()
export class WebhookAdapterRegistry {
  private readonly adaptersBySource = new Map<string, WebhookSourceAdapter>();

  constructor(
    @Inject(WEBHOOK_SOURCE_ADAPTER) adapters: WebhookSourceAdapter[],
  ) {
    for (const adapter of adapters) {
      this.adaptersBySource.set(adapter.source, adapter);
    }
  }

  get(source: string): WebhookSourceAdapter {
    const adapter = this.adaptersBySource.get(source);
    if (!adapter) {
      throw new NotFoundException(
        `No ingestion adapter registered for source "${source}"`,
      );
    }
    return adapter;
  }
}
