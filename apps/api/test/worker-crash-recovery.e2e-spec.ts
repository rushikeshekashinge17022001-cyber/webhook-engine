import { randomUUID } from 'node:crypto';
import { Queue, Worker, Job } from 'bullmq';

/**
 * Proves BullMQ's crash-recovery mechanism directly against a real Redis
 * (this test does not use mongodb-memory-server or boot the Nest app — it
 * is a queue-level proof, independent of which use-case/business logic is
 * wired up). Requires Redis reachable at REDIS_HOST/REDIS_PORT (defaults
 * match docker-compose's host-side mapping: `docker compose up -d redis`
 * before running this file).
 *
 * The mechanism: every BullMQ Worker holds a per-job lock in Redis
 * (TTL = lockDuration) and renews it automatically on a timer while the job
 * is processing. If the worker process dies, that renewal timer dies with
 * it — the lock simply expires. Every worker also runs a periodic stalled-
 * job scan (interval = stalledInterval): any job whose lock has expired
 * without completing is "stalled" and gets moved back to waiting (or
 * failed, once it has stalled maxStalledCount times), where any live
 * worker — including a freshly-restarted one — can pick it up again. No
 * job is silently dropped and none is left double-booked to two workers
 * at once, because the lock is what makes "who currently owns this job"
 * unambiguous.
 *
 * We simulate "worker process crashes mid-job" by force-closing the first
 * Worker (worker.close(true) stops its lock-renewal timer immediately,
 * without waiting for the in-flight job) while its processor function is
 * still deliberately blocked mid-execution, then starting a second Worker
 * (standing in for the restarted process) on the same queue and asserting
 * it picks the job back up and completes it.
 */
describe('Worker crash recovery (e2e)', () => {
  const connection = {
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? 16379),
  };
  // Deliberately short so the test runs in seconds, not the 30s production
  // defaults (job.processor.ts / action.processor.ts) — see their comments.
  const LOCK_DURATION_MS = 1000;
  const STALLED_INTERVAL_MS = 500;

  let queueName: string;
  let queue: Queue;

  beforeEach(() => {
    queueName = `crash-recovery-test-${randomUUID()}`;
    queue = new Queue(queueName, { connection });
  });

  afterEach(async () => {
    await queue.obliterate({ force: true }).catch(() => undefined);
    await queue.close();
  });

  it('recovers a job whose worker crashed mid-processing, without dropping or silently duplicating it', async () => {
    const attempts: number[] = [];
    let firstAttemptStarted: () => void;
    const firstAttemptStartedPromise = new Promise<void>((resolve) => {
      firstAttemptStarted = resolve;
    });

    const processor = async (_job: Job): Promise<string> => {
      const attemptNumber = attempts.length + 1;
      attempts.push(attemptNumber);

      if (attemptNumber === 1) {
        firstAttemptStarted();
        // Simulate unresponsive work: never resolves in time for worker A
        // to renew the lock or complete — worker A gets force-closed out
        // from under it before this returns. unref() so this orphaned
        // timer (worker A is gone long before it fires) doesn't hold the
        // test process open.
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, LOCK_DURATION_MS * 5);
          timer.unref();
        });
        return 'should not get here — worker A was closed first';
      }

      return `completed on attempt ${attemptNumber}`;
    };

    const workerA = new Worker(queueName, processor, {
      connection,
      lockDuration: LOCK_DURATION_MS,
      stalledInterval: STALLED_INTERVAL_MS,
    });

    await queue.add(
      'crash-test-job',
      { seed: 1 },
      { attempts: 3, backoff: { type: 'fixed', delay: 100 } },
    );

    // Wait until worker A has actually picked up and started the job
    // before "crashing" it — otherwise we might close it before it ever
    // acquires the lock, which wouldn't prove anything.
    await firstAttemptStartedPromise;

    // Force-close (not graceful): stops lock renewal immediately, standing
    // in for the process dying mid-job.
    await workerA.close(true);

    const workerB = new Worker(queueName, processor, {
      connection,
      lockDuration: LOCK_DURATION_MS,
      stalledInterval: STALLED_INTERVAL_MS,
    });

    try {
      const result = await new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(
          () =>
            reject(
              new Error(
                'Job did not complete within the expected recovery window',
              ),
            ),
          15_000,
        );
        workerB.on('completed', (_job, returnvalue: string) => {
          clearTimeout(timeout);
          resolve(returnvalue);
        });
        workerB.on('failed', (_job, err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });

      expect(result).toBe('completed on attempt 2');
      // Proves the job was actually redelivered (stalled-job recovery),
      // not merely retried via the normal attempts/backoff path — a fresh
      // worker resumed work BullMQ had already marked as in-progress.
      expect(attempts).toEqual([1, 2]);
    } finally {
      await workerB.close();
    }
  }, 20_000);
});
