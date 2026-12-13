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

  // Better Auth signs session cookies with this. Anyone who has it can forge
  // sessions, so it's long, random, and never committed.
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  // The API's own origin. Better Auth uses it to build links and trusts it as an origin.
  BETTER_AUTH_URL: z.url(),

  // Object storage (S3-compatible). Two endpoints, because the API and the
  // phone reach the same storage at different addresses:
  // - S3_ENDPOINT: how the API reaches it (localhost, same machine).
  // - S3_PUBLIC_ENDPOINT: how the phone reaches it (your LAN IP). Signed URLs
  //   include the host in the signature, so they must be signed for this one.
  S3_ENDPOINT: z.url(),
  S3_PUBLIC_ENDPOINT: z.url(),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET: z.string().min(3).default('wardrobe'),
});

export type Env = z.infer<typeof envSchema>;
