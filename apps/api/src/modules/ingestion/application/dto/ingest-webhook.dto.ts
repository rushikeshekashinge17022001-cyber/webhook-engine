export interface IngestWebhookDto {
  tenantId: string;
  source: string;
  eventType: string;
  idempotencyKey: string;
  correlationId: string;
  payload: Record<string, unknown>;
  headers: Record<string, string>;
}
