import { Module } from '@nestjs/common';

import { ChatsModule } from '../chats/chats.module';
import { UserChatsController } from './user-chats.controller';
import { UserChatsService } from './user-chats.service';

@Module({
  imports: [ChatsModule],
  controllers: [UserChatsController],
  providers: [UserChatsService],
})
export class UserChatsModule {}
