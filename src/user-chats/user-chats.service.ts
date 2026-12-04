import { ForbiddenException, Injectable } from '@nestjs/common';

import { ChatsService } from '../chats/chats.service';
import { ChatListDto } from './dto/chat-list.dto';

@Injectable()
export class UserChatsService {
  constructor(private readonly chatsService: ChatsService) {}

  async list(callerId: string, userId: string): Promise<ChatListDto> {
    if (userId !== callerId) {
      throw new ForbiddenException('You can only list your own chats');
    }

    const chats = await this.chatsService.listForUser(userId);
    // Most recently joined first; for founding members that is the newest chat.
    chats.sort(
      (a, b) =>
        b.joinedAt.getTime() - a.joinedAt.getTime() ||
        a.chat.id.localeCompare(b.chat.id),
    );

    return {
      items: chats.map(({ chat }) =>
        Object.assign(chat, {
          lastMessage: null,
          participantLastSeenAt: null,
        }),
      ),
    };
  }
}
