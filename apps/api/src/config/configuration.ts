export interface AppConfig {
  env: string;
  port: number;
  mongodbUri: string;
  redis: {
    host: string;
    port: number;
    password?: string;
  };
  queue: {
    maxAttempts: number;
    backoffMs: number;
  };
  webhook: {
    defaultSecret: string;
    shopifySecret: string;
    maxBodySize: string;
    enqueueTimeoutMs: number;
  };
  rateLimit: {
    ttlMs: number;
    max: number;
  };
  reconciliation: {
    intervalMs: number;
    maxAttempts: number;
  };
  logLevel: string;
  corsOrigin: string;
}

export default (): { app: AppConfig } => ({
  app: {
    env: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT ?? 3000),
    mongodbUri: process.env.MONGODB_URI ?? '',
    redis: {
      host: process.env.REDIS_HOST ?? 'localhost',
      port: Number(process.env.REDIS_PORT ?? 6379),
      password: process.env.REDIS_PASSWORD || undefined,
    },
    queue: {
      maxAttempts: Number(process.env.JOB_MAX_ATTEMPTS ?? 5),
      backoffMs: Number(process.env.JOB_BACKOFF_MS ?? 2000),
    },
    webhook: {
      defaultSecret: process.env.WEBHOOK_DEFAULT_SECRET ?? '',
      shopifySecret: process.env.SHOPIFY_WEBHOOK_SECRET ?? '',
      maxBodySize: process.env.MAX_WEBHOOK_BODY_SIZE ?? '2mb',
      enqueueTimeoutMs: Number(process.env.ENQUEUE_TIMEOUT_MS ?? 3000),
    },
    rateLimit: {
      ttlMs: Number(process.env.INGEST_RATE_LIMIT_TTL_MS ?? 60_000),
      max: Number(process.env.INGEST_RATE_LIMIT_MAX ?? 300),
    },
    reconciliation: {
      intervalMs: Number(process.env.DISPATCH_RECONCILE_INTERVAL_MS ?? 30_000),
      maxAttempts: Number(process.env.DISPATCH_RECONCILE_MAX_ATTEMPTS ?? 10),
    },
    logLevel: process.env.LOG_LEVEL ?? 'info',
    corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3001',
  },
});
