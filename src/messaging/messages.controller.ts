import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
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
import { NoBodyDto } from '../common/no-body.dto';
import { ListMessagesQueryDto } from './dto/list-messages-query.dto';
import { MessageListDto, MessageResponseDto } from './dto/message-response.dto';
import { LastSeenResponseDto } from './dto/last-seen.dto';
import { ReadReceiptDto } from './dto/read-receipt.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { LastSeenService } from './last-seen.service';
import { MessagesService } from './messages.service';
import { ParseMessageIdPipe } from './parse-message-id.pipe';

@ApiTags('messages')
@ApiBearerAuth()
@ApiParam({ name: 'chatId', format: 'uuid' })
@ApiBadRequestResponse({ description: 'Invalid input' })
@ApiNotFoundResponse({ description: 'Chat not found' })
@UseGuards(ChatMemberGuard)
@Controller('chat/:chatId')
export class MessagesController {
  constructor(
    private readonly messagesService: MessagesService,
    private readonly lastSeenService: LastSeenService,
  ) {}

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

  @Post('message/:messageId/read')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ReadReceiptDto })
  markRead(
    @CurrentMembership() membership: ChatMembership,
    @Param('messageId', ParseMessageIdPipe) messageId: string,
    @Body() _body: NoBodyDto,
  ): Promise<ReadReceiptDto> {
    return this.messagesService.markRead(membership, messageId);
  }

  @Post('lastseen')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: LastSeenResponseDto })
  updateLastSeen(
    @CurrentMembership() membership: ChatMembership,
    @Body() _body: NoBodyDto,
  ): Promise<LastSeenResponseDto> {
    return this.lastSeenService.touch(membership);
  }
}
