import { BadRequestException, Injectable } from '@nestjs/common';

import type { ChatMembership } from '../chats/chats.service';
import { ListMessagesQueryDto } from './dto/list-messages-query.dto';
import { MessageListDto, MessageResponseDto } from './dto/message-response.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { LastMessage, Message, MessageStore } from './message.store';

function toResponse(message: Message): MessageResponseDto {
  return {
    id: message.id,
    chatId: message.chatId,
    senderId: message.senderId,
    content: message.content,
    createdAt: message.createdAt.toISOString(),
    readBy: Object.fromEntries(
      Object.entries(message.readBy).map(([userId, at]) => [
        userId,
        at.toISOString(),
      ]),
    ),
  };
}

@Injectable()
export class MessagesService {
  constructor(private readonly store: MessageStore) {}

  async send(
    membership: ChatMembership,
    dto: SendMessageDto,
  ): Promise<MessageResponseDto> {
    return toResponse(
      await this.store.create(
        membership.chatId,
        membership.userId,
        dto.content,
      ),
    );
  }

  async list(
    membership: ChatMembership,
    query: ListMessagesQueryDto,
  ): Promise<MessageListDto> {
    const page = await this.store.list(membership.chatId, {
      limit: query.limit,
      before: query.before,
      // Members added later do not see what came before (D-029).
      visibleFrom: membership.historyFrom,
    });
    if (!page) {
      throw new BadRequestException('before is not a message of this chat');
    }

    return {
      items: page.messages.map(toResponse),
      nextCursor: page.nextCursor,
      // Last seen is not recorded yet.
      lastSeen: [],
    };
  }

  lastMessages(chatIds: string[]): Promise<Map<string, LastMessage>> {
    return this.store.lastMessages(chatIds);
  }
}
