import { type CanActivate, type ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import type { Request } from 'express';
import type { Auth, AuthSession } from './auth';
import { AUTH, IS_PUBLIC_KEY } from './auth.constants';

export type AuthenticatedRequest = Request & { authSession: AuthSession };

/**
 * A guard runs before the controller method and decides whether the request
 * may continue. This one is registered globally (auth.module.ts), so it runs
 * for every route:
 * 1. Routes marked @Public() pass straight through.
 * 2. Otherwise it asks Better Auth for the session behind the request's
 *    cookie (one indexed lookup in the Session table).
 * 3. No valid session -> 401. Valid -> the session is attached to the request
 *    for @CurrentUser() to read.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Checks the method first, then its controller class.
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const session = await this.auth.api.getSession({
      // Express headers -> the Web standard Headers object Better Auth expects.
      headers: fromNodeHeaders(request.headers),
    });
    if (!session) throw new UnauthorizedException('Sign in required');

    request.authSession = session;
    return true;
  }
}
