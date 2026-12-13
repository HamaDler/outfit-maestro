import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthUser } from './auth';
import { IS_PUBLIC_KEY } from './auth.constants';
import type { AuthenticatedRequest } from './auth.guard';

/**
 * Marks a route (or a whole controller) as reachable without signing in.
 * Every other route requires a session: the guard is global, so forgetting a
 * decorator fails closed (401) instead of leaking data.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Injects the signed-in user into a controller method:
 *   findAll(@CurrentUser() user: AuthUser)
 * The guard has already run and attached the session to the request.
 */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<AuthenticatedRequest>().authSession.user;
});
