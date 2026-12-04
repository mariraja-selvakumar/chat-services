import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { ChatMembership } from '../chats/chats.service';
import { ListMessagesQueryDto } from './dto/list-messages-query.dto';
import { MessageListDto, MessageResponseDto } from './dto/message-response.dto';
import { ReadReceiptDto } from './dto/read-receipt.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { LastSeenService } from './last-seen.service';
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
  constructor(
    private readonly store: MessageStore,
    private readonly lastSeenService: LastSeenService,
  ) {}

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
    // Read together, so that the time limit (D-033) covers the request once.
    const [page, lastSeen] = await Promise.all([
      this.store.list(membership.chatId, {
        limit: query.limit,
        before: query.before,
        // Members added later do not see what came before (D-029).
        visibleFrom: membership.historyFrom,
      }),
      this.lastSeenService.ofMembers(membership.chatId),
    ]);
    if (!page) {
      throw new BadRequestException('before is not a message of this chat');
    }

    // Listing marks nothing as read and does not update last seen.
    return {
      items: page.messages.map(toResponse),
      nextCursor: page.nextCursor,
      lastSeen,
    };
  }

  async markRead(
    membership: ChatMembership,
    messageId: string,
  ): Promise<ReadReceiptDto> {
    const outcome = await this.store.markRead({
      chatId: membership.chatId,
      messageId,
      readerId: membership.userId,
      visibleFrom: membership.historyFrom,
    });
    if (outcome.status === 'not-found') {
      throw new NotFoundException('Message not found');
    }
    if (outcome.status === 'own-message') {
      throw new BadRequestException('You cannot mark your own message as read');
    }

    return {
      messageId,
      userId: membership.userId,
      readAt: outcome.readAt.toISOString(),
    };
  }

  lastMessages(chatIds: string[]): Promise<Map<string, LastMessage>> {
    return this.store.lastMessages(chatIds);
  }
}
