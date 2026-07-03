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
 * this pipe — this is just fast validation. Invoked directly (transform())
 * in ingestion.controller.ts rather than via a @Body() decorator, since the
 * key is derived from headers/raw body through the per-source adapter, not
 * read straight off the request body.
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
