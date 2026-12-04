import { Module } from '@nestjs/common';

import { UsersModule } from '../users/users.module';
import { ChatMembersController } from './chat-members.controller';
import { ChatMembersService } from './chat-members.service';
import { ChatsController } from './chats.controller';
import { ChatsService } from './chats.service';
import { ChatMemberGuard } from './guards/chat-member.guard';

// Chat queries span several tables, so the services use the DataSource.
@Module({
  imports: [UsersModule],
  controllers: [ChatsController, ChatMembersController],
  providers: [ChatsService, ChatMembersService, ChatMemberGuard],
  exports: [ChatsService, ChatMemberGuard],
})
export class ChatsModule {}
