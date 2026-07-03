import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

/**
 * Mongoose's autoIndex build runs in the background the moment each model is
 * compiled and fails silently unless something awaits it — a unique index
 * that can't build (e.g. dirty data already violating it) leaves a core
 * guarantee like webhook_events' exactly-once dedup quietly disabled while
 * the app otherwise looks healthy. Awaiting every registered model's
 * init() here turns that into a startup failure instead, so a broken index
 * can never again ship unnoticed.
 */
@Injectable()
export class IndexVerificationService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IndexVerificationService.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap(): Promise<void> {
    const models = Object.values(this.connection.models);
    await Promise.all(
      models.map(async (model) => {
        try {
          await model.init();
        } catch (error) {
          this.logger.error(
            `Index build failed for model "${model.modelName}" — refusing to start`,
            error instanceof Error ? error.stack : String(error),
          );
          throw error;
        }
      }),
    );
    this.logger.log(`Verified indexes for ${models.length} model(s)`);
  }
}
