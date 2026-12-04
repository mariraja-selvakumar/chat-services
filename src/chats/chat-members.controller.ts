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
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { ApiBodyErrors } from '../common/api-docs.decorators';
import type { AuthenticatedUser } from '../common/current-user.decorator';
import { CurrentUser } from '../common/current-user.decorator';
import { ParseIdPipe } from '../common/parse-id.pipe';
import { ChatMembersService } from './chat-members.service';
import { AddMemberDto } from './dto/add-member.dto';
import { MemberListDto, MemberResponseDto } from './dto/member-response.dto';
import { ChatMemberGuard } from './guards/chat-member.guard';

@ApiTags('chat members')
@ApiBearerAuth()
@ApiParam({ name: 'chatId', type: String, format: 'uuid' })
@ApiUnauthorizedResponse({ description: 'Token missing or invalid' })
@UseGuards(ChatMemberGuard)
@Controller('chat/:chatId/members')
export class ChatMembersController {
  constructor(private readonly membersService: ChatMembersService) {}

  @Get()
  @ApiBadRequestResponse({ description: 'Invalid chatId' })
  @ApiNotFoundResponse({ description: 'Chat not found' })
  @ApiOkResponse({ type: MemberListDto })
  list(@Param('chatId', ParseIdPipe) chatId: string): Promise<MemberListDto> {
    return this.membersService.list(chatId);
  }

  @Post()
  @ApiBodyErrors()
  @ApiBadRequestResponse({ description: 'Invalid input, or not a group' })
  @ApiNotFoundResponse({ description: 'Chat or user not found' })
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
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiBadRequestResponse({ description: 'Invalid ID, or not a group' })
  @ApiNotFoundResponse({ description: 'Chat or member not found' })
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
