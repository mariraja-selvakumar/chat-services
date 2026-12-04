import { Body, Controller, HttpStatus, Post, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';

import { ApiBodyErrors } from '../common/api-docs.decorators';
import type { AuthenticatedUser } from '../common/current-user.decorator';
import { CurrentUser } from '../common/current-user.decorator';
import { ChatsService } from './chats.service';
import { ChatResponseDto } from './dto/chat-response.dto';
import { CreateChatDto } from './dto/create-chat.dto';

@ApiTags('chats')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Token missing or invalid' })
@Controller('chat')
export class ChatsController {
  constructor(private readonly chatsService: ChatsService) {}

  @Post('create')
  @ApiBodyErrors()
  @ApiCreatedResponse({ type: ChatResponseDto })
  @ApiOkResponse({
    type: ChatResponseDto,
    description: 'The direct or self chat already existed',
  })
  @ApiBadRequestResponse({ description: 'Invalid input' })
  @ApiNotFoundResponse({ description: 'A participant does not exist' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateChatDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ChatResponseDto> {
    const { chat, created } = await this.chatsService.create(user.userId, dto);
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return chat;
  }
}
