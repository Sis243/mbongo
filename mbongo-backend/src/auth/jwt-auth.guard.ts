import { AuthGuard } from '@nestjs/passport';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { JwtRequestUser } from './auth.types';
import { managedAccounts } from '../config/runtime-config';

export class JwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = JwtRequestUser>(err: unknown, user: TUser, info: unknown, context: ExecutionContext): TUser {
    const authenticated = super.handleRequest<TUser>(err, user, info, context);
    const request = context.switchToHttp().getRequest<{ method: string; path: string }>();
    const allowed = (request.method === 'POST' && request.path === '/auth/change-pin') ||
      (request.method === 'GET' && request.path === '/users/me');
    if (managedAccounts() && (authenticated as JwtRequestUser).mustChangePin && !allowed) {
      throw new ForbiddenException('Définissez votre propre PIN avant de continuer.');
    }
    return authenticated;
  }
}
