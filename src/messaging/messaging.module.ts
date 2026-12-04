import { Module } from '@nestjs/common';

import { ChatsModule } from '../chats/chats.module';
import { FirebaseModule } from '../firebase/firebase.module';
import { MessageStore } from './message.store';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

@Module({
  imports: [ChatsModule, FirebaseModule],
  controllers: [MessagesController],
  providers: [MessagesService, MessageStore],
  exports: [MessagesService],
})
export class MessagingModule {}
