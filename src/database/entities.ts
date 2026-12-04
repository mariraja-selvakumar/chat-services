import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { ChatMember } from '../chats/entities/chat-member.entity';
import { Chat } from '../chats/entities/chat.entity';
import { User } from '../users/entities/user.entity';

export const ENTITIES = [User, Chat, ChatMember, RefreshToken];
