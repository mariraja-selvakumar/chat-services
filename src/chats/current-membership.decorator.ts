import { createParamDecorator, ExecutionContext } from '@nestjs/common';

import type { ChatMembership } from './chats.service';

/** The caller's membership, as ChatMemberGuard found it. */
export const CurrentMembership = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ChatMembership =>
    context.switchToHttp().getRequest<{ membership: ChatMembership }>()
      .membership,
);
