import { Module } from '@nestjs/common';

import { ChatsModule } from '../chats/chats.module';
import { FirebaseModule } from '../firebase/firebase.module';
import { LastSeenService } from './last-seen.service';
import { LastSeenStore } from './last-seen.store';
import { MessageStore } from './message.store';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

@Module({
  imports: [ChatsModule, FirebaseModule],
  controllers: [MessagesController],
  providers: [MessagesService, MessageStore, LastSeenService, LastSeenStore],
  exports: [MessagesService, LastSeenService],
})
export class MessagingModule {}
