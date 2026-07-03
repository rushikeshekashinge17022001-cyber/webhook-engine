export interface IngestionDispatchFailureProps {
  id: string;
  tenantId: string;
  webhookEventId: string;
  correlationId: string;
  lastError: string;
  attempts: number;
  failedAt: Date;
  resolvedAt: Date | null;
}

/**
 * Bridges the one durability gap `IngestWebhookUseCase` alone can't close:
 * the WebhookEvent insert and the BullMQ enqueue are two separate writes to
 * two separate stores, so a Redis outage/timeout between them leaves an
 * event durably stored but never queued for evaluation. This row is the
 * record that a hand-off is still pending — see
 * docs/adr/0005-dispatch-reconciliation.md.
 */
export class IngestionDispatchFailure {
  readonly id: string;
  readonly tenantId: string;
  readonly webhookEventId: string;
  readonly correlationId: string;
  readonly lastError: string;
  readonly attempts: number;
  readonly failedAt: Date;
  readonly resolvedAt: Date | null;

  constructor(props: IngestionDispatchFailureProps) {
    this.id = props.id;
    this.tenantId = props.tenantId;
    this.webhookEventId = props.webhookEventId;
    this.correlationId = props.correlationId;
    this.lastError = props.lastError;
    this.attempts = props.attempts;
    this.failedAt = props.failedAt;
    this.resolvedAt = props.resolvedAt;
  }
}
