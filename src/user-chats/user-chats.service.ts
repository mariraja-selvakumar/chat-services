import { ForbiddenException, Injectable } from '@nestjs/common';

import { ChatsService } from '../chats/chats.service';
import { LastSeenService } from '../messaging/last-seen.service';
import { MessagesService } from '../messaging/messages.service';
import { ChatListDto } from './dto/chat-list.dto';

/** Combines chats from PostgreSQL with their messages from Firestore. */
@Injectable()
export class UserChatsService {
  constructor(
    private readonly chatsService: ChatsService,
    private readonly messagesService: MessagesService,
    private readonly lastSeenService: LastSeenService,
  ) {}

  async list(callerId: string, userId: string): Promise<ChatListDto> {
    if (userId !== callerId) {
      throw new ForbiddenException('You can only list your own chats');
    }

    const chats = await this.chatsService.listForUser(userId);
    // Two batch reads, however many chats there are.
    const [lastMessages, lastSeen] = await Promise.all([
      this.messagesService.lastMessages(chats.map(({ chat }) => chat.id)),
      this.lastSeenService.byChat(
        // Only direct and self chats have a participant.
        chats.flatMap(({ chat }) =>
          chat.participant
            ? [{ chatId: chat.id, userId: chat.participant.id }]
            : [],
        ),
      ),
    ]);

    const entries = chats.map(({ chat, joinedAt, historyFrom }) => {
      const latest = lastMessages.get(chat.id);
      // A message from before the member was added stays hidden (D-029).
      const visible =
        latest && (!historyFrom || latest.createdAt >= historyFrom)
          ? latest
          : null;
      return { chat, visible, activeAt: visible?.createdAt ?? joinedAt };
    });

    // Most recently active first.
    entries.sort(
      (a, b) =>
        b.activeAt.getTime() - a.activeAt.getTime() ||
        a.chat.id.localeCompare(b.chat.id),
    );

    return {
      items: entries.map(({ chat, visible }) =>
        Object.assign(chat, {
          lastMessage: visible && {
            id: visible.id,
            senderId: visible.senderId,
            preview: visible.preview,
            createdAt: visible.createdAt.toISOString(),
          },
          participantLastSeenAt: lastSeen.get(chat.id)?.toISOString() ?? null,
        }),
      ),
    };
  }
}
