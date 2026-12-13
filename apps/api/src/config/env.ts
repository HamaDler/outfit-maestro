import { z } from 'zod';

/** An optional secret: an empty line in .env (`KEY=`) counts as "not set". */
const optionalSecret = z.preprocess((value) => (value === '' ? undefined : value), z.string().min(1).optional());

/**
 * Which model does which job, as "provider:model-id". Changing a model is an
 * env change, not a code change. Only the providers listed here are wired up.
 */
const modelSpec = z.string().regex(/^(google|anthropic|deepseek):[\w.-]+$/, 'Use "google:<model>", "anthropic:<model>" or "deepseek:<model>"');
/** Try-on can also use OpenRouter (prepaid credits); its model ids contain a slash. */
const tryOnModelSpec = z
  .string()
  .regex(/^(google|openrouter):[\w./-]+$/, 'Use "google:<model>" or "openrouter:<vendor>/<model>"');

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

  // Job queue (BullMQ). The API both adds jobs and runs the workers.
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).default('redis://localhost:6379'),

  // AI provider keys. Optional: without a key the features that need that
  // provider answer 503 "not configured", and everything else keeps working.
  GOOGLE_GENERATIVE_AI_API_KEY: optionalSecret,
  ANTHROPIC_API_KEY: optionalSecret,
  DEEPSEEK_API_KEY: optionalSecret,
  OPENROUTER_API_KEY: optionalSecret,

  // deepseek-flash reads images too (DeepSeek's API; the SDK's table hasn't caught up).
  AI_TAGGING_MODEL: modelSpec.default('deepseek:deepseek-flash'),
  AI_OUTFIT_MODEL: modelSpec.default('deepseek:deepseek-flash'),
  // Used only when the user asks to "try again, better".
  AI_OUTFIT_STRONG_MODEL: modelSpec.default('deepseek:deepseek-v4-pro'),
  AI_PROFILE_MODEL: modelSpec.default('deepseek:deepseek-flash'),
  AI_TRYON_MODEL: tryOnModelSpec.default('openrouter:google/gemini-nano-banana-3'),

  // Background removal runs locally (BiRefNet_lite, MIT). Path is relative to apps/api.
  BG_REMOVAL_MODEL_PATH: z.string().default('models/birefnet_lite_fp32.onnx'),

  // Try-ons cost real money per image; this caps them per user per day.
  TRYON_DAILY_LIMIT: z.coerce.number().int().min(0).default(5),
});

export type Env = z.infer<typeof envSchema>;
