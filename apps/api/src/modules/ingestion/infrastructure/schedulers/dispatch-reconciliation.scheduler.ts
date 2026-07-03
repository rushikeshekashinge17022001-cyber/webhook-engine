import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { ReconcileDispatchFailuresUseCase } from '../../application/use-cases/reconcile-dispatch-failures.use-case';
import { AppConfig } from '../../../../config/configuration';

const RECONCILE_INTERVAL_NAME = 'dispatch-reconciliation';

/**
 * Runs ReconcileDispatchFailuresUseCase on a timer, registered
 * programmatically (rather than @Interval(fixedMs)) so the interval is
 * configurable via DISPATCH_RECONCILE_INTERVAL_MS instead of a hardcoded
 * constant. Requires ScheduleModule.forRoot() in AppModule.
 */
@Injectable()
export class DispatchReconciliationScheduler implements OnModuleInit {
  private readonly logger = new Logger(DispatchReconciliationScheduler.name);
  private running = false;

  constructor(
    private readonly reconcileDispatchFailuresUseCase: ReconcileDispatchFailuresUseCase,
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    const app = this.configService.get<AppConfig>('app');
    const intervalMs = app?.reconciliation.intervalMs ?? 30_000;

    const interval = setInterval(() => {
      void this.runOnce();
    }, intervalMs);
    // Don't let this timer keep the process alive on its own — it's
    // background maintenance, not a reason to delay shutdown.
    interval.unref();
    this.schedulerRegistry.addInterval(RECONCILE_INTERVAL_NAME, interval);
  }

  private async runOnce(): Promise<void> {
    // A slow batch (many failures, or a still-degraded Redis) must not
    // overlap with the next tick — that would pile up concurrent retries
    // for the same rows.
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      await this.reconcileDispatchFailuresUseCase.execute();
    } catch (error) {
      this.logger.error(
        `Dispatch reconciliation sweep failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    } finally {
      this.running = false;
    }
  }
}
