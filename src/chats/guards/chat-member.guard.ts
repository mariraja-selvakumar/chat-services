import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';

import type { AuthenticatedUser } from '../../common/current-user.decorator';
import { ChatMembership, ChatsService } from '../chats.service';

interface ChatRequest {
  params: { chatId?: string };
  user: AuthenticatedUser;
  membership?: ChatMembership;
}

/** For /chat/:chatId/... routes. Non-members cannot tell the chat exists. */
@Injectable()
export class ChatMemberGuard implements CanActivate {
  constructor(private readonly chatsService: ChatsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ChatRequest>();
    const { chatId } = request.params;
    // Guards run before pipes, so the format is checked here.
    if (!chatId || !isUUID(chatId)) {
      throw new BadRequestException('chatId must be a UUID');
    }

    const membership = await this.chatsService.findMembership(
      chatId,
      request.user.userId,
    );
    if (!membership) throw new NotFoundException('Chat not found');

    request.membership = membership;
    return true;
  }
}
