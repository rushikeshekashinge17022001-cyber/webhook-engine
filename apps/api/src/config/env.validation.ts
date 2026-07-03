import * as Joi from 'joi';

/**
 * Fails fast on boot if a required variable is missing/malformed, instead of
 * failing later with a confusing runtime error (e.g. a missing Redis host
 * surfacing as a BullMQ connection timeout deep inside a processor).
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().default(3000),

  MONGODB_URI: Joi.string().uri().required(),

  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_PASSWORD: Joi.string().allow('').optional(),

  JOB_MAX_ATTEMPTS: Joi.number().default(5),
  JOB_BACKOFF_MS: Joi.number().default(2000),

  WEBHOOK_DEFAULT_SECRET: Joi.string().required(),
  SHOPIFY_WEBHOOK_SECRET: Joi.string().required(),

  LOG_LEVEL: Joi.string()
    .valid('trace', 'debug', 'info', 'warn', 'error')
    .default('info'),

  CORS_ORIGIN: Joi.string().default('http://localhost:3001'),
}).unknown(true);
