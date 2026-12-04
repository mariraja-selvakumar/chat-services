import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import type { AuthenticatedUser } from '../common/current-user.decorator';
import { CurrentUser } from '../common/current-user.decorator';
import { ParseIdPipe } from '../common/parse-id.pipe';
import { ChatListDto } from './dto/chat-list.dto';
import { UserChatsService } from './user-chats.service';

@ApiTags('chats')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Token missing or invalid' })
@Controller('user')
export class UserChatsController {
  constructor(private readonly userChatsService: UserChatsService) {}

  @Get(':userId/chats')
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOkResponse({ type: ChatListDto })
  @ApiBadRequestResponse({ description: 'Invalid userId' })
  @ApiForbiddenResponse({ description: 'userId is not the caller' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', ParseIdPipe) userId: string,
  ): Promise<ChatListDto> {
    return this.userChatsService.list(user.userId, userId);
  }
}
