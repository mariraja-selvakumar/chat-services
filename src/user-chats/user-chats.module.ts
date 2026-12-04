import { Module } from '@nestjs/common';

import { ChatsModule } from '../chats/chats.module';
import { MessagingModule } from '../messaging/messaging.module';
import { UserChatsController } from './user-chats.controller';
import { UserChatsService } from './user-chats.service';

@Module({
  imports: [ChatsModule, MessagingModule],
  controllers: [UserChatsController],
  providers: [UserChatsService],
})
export class UserChatsModule {}
