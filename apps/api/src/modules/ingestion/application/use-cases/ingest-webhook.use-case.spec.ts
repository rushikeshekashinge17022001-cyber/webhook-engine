import { IngestWebhookUseCase } from './ingest-webhook.use-case';
import { DuplicateWebhookEventError } from '../../domain/errors/duplicate-webhook-event.error';
import { WebhookEvent } from '../../domain/entities/webhook-event.entity';

describe('IngestWebhookUseCase', () => {
  const dto = {
    tenantId: 'tenant-1',
    source: 'generic',
    eventType: 'order.created',
    idempotencyKey: 'key-1',
    correlationId: 'corr-1',
    payload: { orderId: '1' },
    headers: {},
  };

  function makeEvent(): WebhookEvent {
    return new WebhookEvent({
      id: 'event-1',
      tenantId: dto.tenantId,
      source: dto.source,
      eventType: dto.eventType,
      idempotencyKey: dto.idempotencyKey,
      correlationId: dto.correlationId,
      payload: dto.payload,
      headers: dto.headers,
      receivedAt: new Date(),
    });
  }

  function makeUseCase(overrides: {
    jobQueueAdd: jest.Mock;
    enqueueTimeoutMs?: number;
  }) {
    const webhookEventRepository = {
      create: jest.fn().mockResolvedValue(makeEvent()),
      findById: jest.fn(),
    };
    const dispatchFailureRepository = {
      recordFailure: jest.fn().mockResolvedValue(undefined),
      findUnresolvedBatch: jest.fn(),
      markResolved: jest.fn(),
    };
    const jobQueue = { add: overrides.jobQueueAdd };
    const configService = {
      get: jest.fn().mockReturnValue({
        queue: { maxAttempts: 5, backoffMs: 2000 },
        webhook: { enqueueTimeoutMs: overrides.enqueueTimeoutMs ?? 3000 },
      }),
    };

    const useCase = new IngestWebhookUseCase(
      webhookEventRepository,
      dispatchFailureRepository,
      jobQueue as never,
      configService as never,
    );

    return {
      useCase,
      webhookEventRepository,
      dispatchFailureRepository,
      jobQueue,
    };
  }

  it('stores the event and enqueues evaluation on the happy path', async () => {
    const { useCase, jobQueue, dispatchFailureRepository } = makeUseCase({
      jobQueueAdd: jest.fn().mockResolvedValue(undefined),
    });

    const result = await useCase.execute(dto);

    expect(result.status).toBe('accepted');
    expect(jobQueue.add).toHaveBeenCalledTimes(1);
    expect(dispatchFailureRepository.recordFailure).not.toHaveBeenCalled();
  });

  it('returns a duplicate result without touching the queue when the store rejects a repeat idempotency key', async () => {
    const webhookEventRepository = {
      create: jest
        .fn()
        .mockRejectedValue(
          new DuplicateWebhookEventError(dto.tenantId, dto.idempotencyKey),
        ),
      findById: jest.fn(),
    };
    const dispatchFailureRepository = {
      recordFailure: jest.fn(),
      findUnresolvedBatch: jest.fn(),
      markResolved: jest.fn(),
    };
    const jobQueue = { add: jest.fn() };
    const configService = { get: jest.fn() };

    const useCase = new IngestWebhookUseCase(
      webhookEventRepository,
      dispatchFailureRepository,
      jobQueue as never,
      configService as never,
    );

    const result = await useCase.execute(dto);

    expect(result.status).toBe('duplicate');
    expect(jobQueue.add).not.toHaveBeenCalled();
  });

  it('still acks accepted and records a dispatch failure when enqueueing rejects', async () => {
    const { useCase, dispatchFailureRepository } = makeUseCase({
      jobQueueAdd: jest.fn().mockRejectedValue(new Error('redis unreachable')),
    });

    const result = await useCase.execute(dto);

    expect(result.status).toBe('accepted');
    expect(dispatchFailureRepository.recordFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: dto.tenantId,
        webhookEventId: 'event-1',
        reason: 'redis unreachable',
      }),
    );
  });

  it('does not hang the ack when the queue never resolves — a bounded timeout still acks and records the failure', async () => {
    const neverResolves = new Promise<void>(() => undefined);
    const { useCase, dispatchFailureRepository } = makeUseCase({
      jobQueueAdd: jest.fn().mockReturnValue(neverResolves),
      enqueueTimeoutMs: 10,
    });

    const result = await useCase.execute(dto);

    expect(result.status).toBe('accepted');
    expect(dispatchFailureRepository.recordFailure).toHaveBeenCalledWith(
      expect.objectContaining({ webhookEventId: 'event-1' }),
    );
  });
});
