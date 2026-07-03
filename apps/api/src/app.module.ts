import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import Redis from 'ioredis';
import configuration, { AppConfig } from './config/configuration';
import { envValidationSchema } from './config/env.validation';
import { mongooseConfigFactory } from './database/mongoose.providers';
import { TenantsModule } from './modules/tenants/tenants.module';
import { AuditModule } from './modules/audit/audit.module';
import { IngestionModule } from './modules/ingestion/interface/ingestion.module';
import { RulesModule } from './modules/rules/interface/rules.module';
import { JobsModule } from './modules/jobs/interface/jobs.module';
import { ActionsModule } from './modules/actions/interface/actions.module';
import { CorrelationLoggerService } from './logging/correlation-logger.service';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: envValidationSchema,
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: mongooseConfigFactory,
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const app = configService.get<AppConfig>('app');
        const logger = new Logger('RedisConnection');
        // ioredis emits 'error' on every failed connection attempt; an
        // EventEmitter's 'error' event with no listener crashes the whole
        // Node process. Without this handler, a transient Redis blip (not
        // just a down Redis at boot) would take down ingestion along with
        // the queues — ioredis's own retryStrategy still reconnects
        // underneath, this only stops the crash.
        const connection = new Redis({
          host: app?.redis.host,
          port: app?.redis.port,
          password: app?.redis.password,
          maxRetriesPerRequest: null,
        });
        connection.on('error', (err) =>
          logger.error(`Redis connection error: ${err.message}`),
        );
        return { connection };
      },
    }),
    TenantsModule,
    AuditModule,
    IngestionModule,
    RulesModule,
    JobsModule,
    ActionsModule,
  ],
  controllers: [HealthController],
  providers: [CorrelationLoggerService],
})
export class AppModule {}
