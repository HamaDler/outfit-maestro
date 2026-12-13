import { z } from 'zod';

/**
 * Every env var the API needs, validated once at boot. @nestjs/config accepts
 * any Standard Schema (zod 4 is one) as `validationSchema`; if parsing fails,
 * Nest refuses to start and prints which variables are wrong.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // Env vars are always strings; coerce turns "3000" into 3000.
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error: 'DATABASE_URL must be a postgresql:// connection string',
  }),
});

export type Env = z.infer<typeof envSchema>;
