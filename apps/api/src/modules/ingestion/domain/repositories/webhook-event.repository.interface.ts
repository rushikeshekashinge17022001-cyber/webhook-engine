import {
  WebhookEvent,
  WebhookEventProps,
} from '../entities/webhook-event.entity';

export type NewWebhookEvent = Omit<WebhookEventProps, 'id'>;

export const WEBHOOK_EVENT_REPOSITORY = Symbol('WEBHOOK_EVENT_REPOSITORY');

/**
 * create() and findById() ONLY — deliberately no update(), no delete(), no
 * upsert(). This is what makes WebhookEvent immutability a compile-time
 * guarantee rather than a convention: no implementation of this interface
 * can expose a mutation path without first changing the interface (and
 * everything that depends on it).
 *
 * create() must translate a duplicate-key error on the
 * (tenantId, idempotencyKey) unique index into a typed "already exists"
 * result rather than letting a raw Mongo error escape — see
 * webhook-event.mongo-repository.ts and docs/adr/0001-idempotency-strategy.md.
 */
export interface IWebhookEventRepository {
  create(event: NewWebhookEvent): Promise<WebhookEvent>;
  /** Tenant scoping is automatic (tenantScopePlugin, via AsyncLocalStorage) — no tenantId parameter by design. */
  findById(id: string): Promise<WebhookEvent | null>;
}
