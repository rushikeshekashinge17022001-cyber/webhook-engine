export interface WebhookEventProps {
  id: string;
  tenantId: string;
  source: string;
  eventType: string;
  idempotencyKey: string;
  correlationId: string;
  payload: Record<string, unknown>;
  headers: Record<string, string>;
  receivedAt: Date;
}

/**
 * Immutable by construction: every field is readonly and there is no
 * setter, no with-style copy method, nothing that produces a mutated copy
 * for persistence. Pairs with IWebhookEventRepository, which exposes only
 * create()/findById() — the entity shape and the repository contract both
 * make "WebhookEvent never changes after ingestion" true at compile time.
 */
export class WebhookEvent {
  readonly id: string;
  readonly tenantId: string;
  readonly source: string;
  readonly eventType: string;
  readonly idempotencyKey: string;
  readonly correlationId: string;
  readonly payload: Record<string, unknown>;
  readonly headers: Record<string, string>;
  readonly receivedAt: Date;

  constructor(props: WebhookEventProps) {
    this.id = props.id;
    this.tenantId = props.tenantId;
    this.source = props.source;
    this.eventType = props.eventType;
    this.idempotencyKey = props.idempotencyKey;
    this.correlationId = props.correlationId;
    this.payload = props.payload;
    this.headers = props.headers;
    this.receivedAt = props.receivedAt;
  }
}
