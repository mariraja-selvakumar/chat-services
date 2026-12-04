import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import type { ChatMembership } from '../chats/chats.service';
import { CurrentMembership } from '../chats/current-membership.decorator';
import { ChatMemberGuard } from '../chats/guards/chat-member.guard';
import { ListMessagesQueryDto } from './dto/list-messages-query.dto';
import { MessageListDto, MessageResponseDto } from './dto/message-response.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { MessagesService } from './messages.service';

@ApiTags('messages')
@ApiBearerAuth()
@ApiParam({ name: 'chatId', format: 'uuid' })
@ApiBadRequestResponse({ description: 'Invalid input' })
@ApiNotFoundResponse({ description: 'Chat not found' })
@UseGuards(ChatMemberGuard)
@Controller('chat/:chatId')
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Post('message/send')
  @ApiCreatedResponse({ type: MessageResponseDto })
  send(
    @CurrentMembership() membership: ChatMembership,
    @Body() dto: SendMessageDto,
  ): Promise<MessageResponseDto> {
    return this.messagesService.send(membership, dto);
  }

  @Get('messages')
  @ApiOkResponse({ type: MessageListDto })
  list(
    @CurrentMembership() membership: ChatMembership,
    @Query() query: ListMessagesQueryDto,
  ): Promise<MessageListDto> {
    return this.messagesService.list(membership, query);
  }
}
