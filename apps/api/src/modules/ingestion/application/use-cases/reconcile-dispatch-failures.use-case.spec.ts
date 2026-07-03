import { ReconcileDispatchFailuresUseCase } from './reconcile-dispatch-failures.use-case';
import { IngestionDispatchFailure } from '../../domain/entities/ingestion-dispatch-failure.entity';

describe('ReconcileDispatchFailuresUseCase', () => {
  function makeFailure(overrides: Partial<IngestionDispatchFailure> = {}) {
    return new IngestionDispatchFailure({
      id: 'failure-1',
      tenantId: 'tenant-1',
      webhookEventId: 'event-1',
      correlationId: 'corr-1',
      lastError: 'redis unreachable',
      attempts: 1,
      failedAt: new Date(),
      resolvedAt: null,
      ...overrides,
    });
  }

  function makeUseCase(jobQueueAdd: jest.Mock) {
    const dispatchFailureRepository = {
      recordFailure: jest.fn().mockResolvedValue(undefined),
      findUnresolvedBatch: jest.fn().mockResolvedValue([makeFailure()]),
      markResolved: jest.fn().mockResolvedValue(undefined),
    };
    const jobQueue = { add: jobQueueAdd };
    const configService = {
      get: jest.fn().mockReturnValue({
        queue: { maxAttempts: 5, backoffMs: 2000 },
        reconciliation: { maxAttempts: 10 },
      }),
    };

    const useCase = new ReconcileDispatchFailuresUseCase(
      dispatchFailureRepository,
      jobQueue as never,
      configService as never,
    );

    return { useCase, dispatchFailureRepository, jobQueue };
  }

  it('re-enqueues with the original deterministic job id and marks the row resolved on success', async () => {
    const { useCase, dispatchFailureRepository, jobQueue } = makeUseCase(
      jest.fn().mockResolvedValue(undefined),
    );

    await useCase.execute();

    expect(jobQueue.add).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        webhookEventId: 'event-1',
        tenantId: 'tenant-1',
      }),
      expect.objectContaining({ jobId: 'evaluate-event-1' }),
    );
    expect(dispatchFailureRepository.markResolved).toHaveBeenCalledWith(
      'failure-1',
    );
  });

  it('bumps the attempt count instead of leaving it stuck when the retry itself fails', async () => {
    const { useCase, dispatchFailureRepository } = makeUseCase(
      jest.fn().mockRejectedValue(new Error('still unreachable')),
    );

    await useCase.execute();

    expect(dispatchFailureRepository.markResolved).not.toHaveBeenCalled();
    expect(dispatchFailureRepository.recordFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        webhookEventId: 'event-1',
        reason: 'still unreachable',
      }),
    );
  });
});
