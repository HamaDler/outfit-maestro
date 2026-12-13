import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import type { PrismaClient } from '../generated/prisma/client';

interface AuthOptions {
  secret: string;
  baseURL: string;
  isDevelopment: boolean;
}

/**
 * Builds the Better Auth instance. It's a factory (not a module-level
 * constant) so it can use the app's PrismaService and validated config, which
 * only exist once Nest has started. See auth.module.ts.
 *
 * Better Auth owns everything under /api/auth: sign-up, sign-in, sign-out,
 * password hashing, and session storage (the Session table).
 */
export function createAuth(prisma: PrismaClient, options: AuthOptions) {
  return betterAuth({
    secret: options.secret,
    baseURL: options.baseURL,
    basePath: '/api/auth',
    database: prismaAdapter(prisma, { provider: 'postgresql' }),
    emailAndPassword: { enabled: true },
    // Lets the Expo app use cookie-based sessions: the app stores the session
    // cookie in SecureStore and sends it back as a Cookie header.
    plugins: [expo()],
    // Better Auth rejects sign-in/sign-up requests from unknown origins (a
    // CSRF defense). The app identifies itself with its URL scheme; in
    // development Expo Go uses exp://<your-ip>:8081 instead.
    trustedOrigins: ['wardrobe://', ...(options.isDevelopment ? ['exp://', 'exp://**'] : [])],
    advanced: {
      database: {
        // Let the database create ids (@default(cuid()) in schema.prisma)
        // instead of Better Auth generating its own format.
        generateId: false,
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
/** What getSession() returns for a signed-in request: { user, session }. */
export type AuthSession = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>;
export type AuthUser = AuthSession['user'];
