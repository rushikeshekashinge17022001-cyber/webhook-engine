import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';

/**
 * Rejects malformed idempotency keys early, before ingestion attempts an
 * insert. The actual exactly-once guarantee comes from the unique compound
 * index on (tenantId, idempotencyKey) in webhook-event.indexes.ts, not from
 * this pipe — this is just fast validation.
 *
 * TODO(Phase 2): wire into IngestWebhookDto once the ingestion controller
 * exists.
 */
@Injectable()
export class IdempotencyPipe implements PipeTransform {
  transform(value: unknown, _metadata: ArgumentMetadata): string {
    if (
      typeof value !== 'string' ||
      value.trim().length === 0 ||
      value.length > 256
    ) {
      throw new BadRequestException('Invalid idempotency key');
    }
    return value.trim();
  }
}
