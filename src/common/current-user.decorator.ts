import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** What the access token proves about the caller. */
export interface AuthenticatedUser {
  userId: string;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest<{ user: AuthenticatedUser }>().user,
);
