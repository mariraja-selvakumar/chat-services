import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import type { AuthenticatedUser } from '../common/current-user.decorator';
import { CurrentUser } from '../common/current-user.decorator';
import { ParseIdPipe } from '../common/parse-id.pipe';
import { ChatMembersService } from './chat-members.service';
import { AddMemberDto } from './dto/add-member.dto';
import { MemberListDto, MemberResponseDto } from './dto/member-response.dto';
import { ChatMemberGuard } from './guards/chat-member.guard';

@ApiTags('chat members')
@ApiBearerAuth()
@ApiParam({ name: 'chatId', format: 'uuid' })
@ApiBadRequestResponse({ description: 'Invalid input, or not a group' })
@ApiNotFoundResponse({ description: 'Chat, user or member not found' })
@UseGuards(ChatMemberGuard)
@Controller('chat/:chatId/members')
export class ChatMembersController {
  constructor(private readonly membersService: ChatMembersService) {}

  @Get()
  @ApiOkResponse({ type: MemberListDto })
  list(@Param('chatId', ParseIdPipe) chatId: string): Promise<MemberListDto> {
    return this.membersService.list(chatId);
  }

  @Post()
  @ApiCreatedResponse({ type: MemberResponseDto })
  @ApiForbiddenResponse({ description: 'Caller is not the admin' })
  @ApiConflictResponse({
    description: 'Already a member, or the group is full',
  })
  add(
    @Param('chatId', ParseIdPipe) chatId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddMemberDto,
  ): Promise<MemberResponseDto> {
    return this.membersService.add(chatId, user.userId, dto.userId);
  }

  @Delete(':userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiForbiddenResponse({ description: 'Caller may only remove themselves' })
  remove(
    @Param('chatId', ParseIdPipe) chatId: string,
    @Param('userId', ParseIdPipe) userId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.membersService.remove(chatId, user.userId, userId);
  }
}
