import { Injectable } from '@nestjs/common';

import { ChatMembership, ChatsService } from '../chats/chats.service';
import { LastSeenDto, LastSeenResponseDto } from './dto/last-seen.dto';
import { ChatUser, LastSeenStore } from './last-seen.store';

@Injectable()
export class LastSeenService {
  constructor(
    private readonly store: LastSeenStore,
    private readonly chatsService: ChatsService,
  ) {}

  /** A member can only ever update their own value. */
  async touch({
    chatId,
    userId,
  }: ChatMembership): Promise<LastSeenResponseDto> {
    const lastSeenAt = await this.store.touch(chatId, userId);
    return { chatId, userId, lastSeenAt: lastSeenAt.toISOString() };
  }

  /** Current members only: values left by former members are not shown. */
  async ofMembers(chatId: string): Promise<LastSeenDto[]> {
    const userIds = await this.chatsService.memberIds(chatId);
    const found = await this.store.find(
      userIds.map((userId) => ({ chatId, userId })),
    );
    return found.map(({ userId, lastSeenAt }) => ({
      userId,
      lastSeenAt: lastSeenAt.toISOString(),
    }));
  }

  /** Chat ID to the time, for one user in each of several chats. */
  async byChat(pairs: ChatUser[]): Promise<Map<string, Date>> {
    const found = await this.store.find(pairs);
    return new Map(found.map((entry) => [entry.chatId, entry.lastSeenAt]));
  }
}
