import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { isUniqueViolation } from '../database/unique-violation';
import { UsersService } from '../users/users.service';
import { ChatResponseDto } from './dto/chat-response.dto';
import { CreateChatDto } from './dto/create-chat.dto';
import { ChatMember } from './entities/chat-member.entity';
import { Chat, ChatType } from './entities/chat.entity';

export interface CreatedChat {
  chat: ChatResponseDto;
  /** False when an existing direct or self chat was returned. */
  created: boolean;
}

/** A chat as one of its members sees it. */
export interface UserChat {
  chat: ChatResponseDto;
  /** When that member joined. */
  joinedAt: Date;
  /** Set for members added later: messages before it are hidden from them. */
  historyFrom: Date | null;
}

export type ChatMembership = Pick<
  ChatMember,
  'chatId' | 'userId' | 'role' | 'historyFrom'
>;

type UserChatRow = {
  id: string;
  type: ChatType;
  name: string | null;
  created_at: Date;
  joined_at: Date;
  history_from: Date | null;
  member_count: number;
} & (
  | { participant_id: string; participant_name: string }
  | { participant_id: null; participant_name: null }
);

// One query for any number of chats. In a direct chat "participant" is the
// other member; ordering by "is it me" falls back to the caller in a self chat.
const USER_CHATS_SQL = `
  SELECT c.id, c.type, c.name, c.created_at, me.joined_at, me.history_from,
         (SELECT count(*)::int FROM chat_members m
           WHERE m.chat_id = c.id) AS member_count,
         p.id AS participant_id, p.display_name AS participant_name
    FROM chat_members me
    JOIN chats c ON c.id = me.chat_id
    LEFT JOIN LATERAL (
      SELECT u.id, u.display_name
        FROM chat_members other
        JOIN users u ON u.id = other.user_id
       WHERE other.chat_id = c.id AND c.type = 'direct'
       ORDER BY other.user_id = me.user_id
       LIMIT 1
    ) p ON true
   WHERE me.user_id = $1 AND ($2::uuid IS NULL OR c.id = $2::uuid)
`;

@Injectable()
export class ChatsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly usersService: UsersService,
  ) {}

  create(creatorId: string, dto: CreateChatDto): Promise<CreatedChat> {
    // The DTO guarantees the fields that belong to each type.
    return dto.type === 'direct'
      ? this.findOrCreateDirect(creatorId, dto.participantId!)
      : this.createGroup(creatorId, dto.name!, dto.participantIds!);
  }

  findMembership(
    chatId: string,
    userId: string,
  ): Promise<ChatMembership | null> {
    return this.dataSource.getRepository(ChatMember).findOne({
      where: { chatId, userId },
      select: { chatId: true, userId: true, role: true, historyFrom: true },
    });
  }

  /** Who is in the chat now. */
  async memberIds(chatId: string): Promise<string[]> {
    const members = await this.dataSource.getRepository(ChatMember).find({
      where: { chatId },
      select: { chatId: true, userId: true },
      order: { userId: 'ASC' },
    });
    return members.map((member) => member.userId);
  }

  listForUser(userId: string): Promise<UserChat[]> {
    return this.queryUserChats(userId, null);
  }

  private async findOrCreateDirect(
    creatorId: string,
    participantId: string,
  ): Promise<CreatedChat> {
    if (!(await this.usersService.findPublic(participantId))) {
      throw new NotFoundException('User not found');
    }

    const directKey = [creatorId, participantId].sort().join(':');
    const chats = this.dataSource.getRepository(Chat);
    const existing = await chats.findOneBy({ directKey });
    if (existing) return this.describe(existing.id, creatorId, false);

    try {
      const chatId = await this.insertChat(
        { type: 'direct', directKey, createdById: creatorId },
        // A self chat has a single member.
        [...new Set([creatorId, participantId])].map((userId) => ({
          userId,
          role: 'member' as const,
        })),
      );
      return await this.describe(chatId, creatorId, true);
    } catch (error) {
      if (!isUniqueViolation(error, 'uq_chats_direct_key')) throw error;

      // A concurrent request created it first.
      const winner = await chats.findOneByOrFail({ directKey });
      return this.describe(winner.id, creatorId, false);
    }
  }

  private async createGroup(
    creatorId: string,
    name: string,
    participantIds: string[],
  ): Promise<CreatedChat> {
    if (participantIds.includes(creatorId)) {
      throw new BadRequestException(
        'participantIds must not include your own ID',
      );
    }
    if (!(await this.usersService.allExist(participantIds))) {
      throw new NotFoundException('User not found');
    }

    const chatId = await this.insertChat(
      { type: 'group', name, createdById: creatorId },
      [
        { userId: creatorId, role: 'admin' },
        ...participantIds.map((userId) => ({
          userId,
          role: 'member' as const,
        })),
      ],
    );
    return this.describe(chatId, creatorId, true);
  }

  /** The chat and all its members, or nothing. */
  private insertChat(
    chat: Pick<Chat, 'type' | 'createdById'> &
      Partial<Pick<Chat, 'name' | 'directKey'>>,
    members: Pick<ChatMember, 'userId' | 'role'>[],
  ): Promise<string> {
    return this.dataSource.transaction(async (manager) => {
      const { id } = await manager.save(Chat, { ...chat });
      await manager.insert(
        ChatMember,
        members.map((member) => ({ ...member, chatId: id })),
      );
      return id;
    });
  }

  private async describe(
    chatId: string,
    userId: string,
    created: boolean,
  ): Promise<CreatedChat> {
    const [found] = await this.queryUserChats(userId, chatId);
    return { chat: found.chat, created };
  }

  private async queryUserChats(
    userId: string,
    chatId: string | null,
  ): Promise<UserChat[]> {
    const rows = await this.dataSource.query<UserChatRow[]>(USER_CHATS_SQL, [
      userId,
      chatId,
    ]);

    return rows.map((row) => ({
      joinedAt: row.joined_at,
      historyFrom: row.history_from,
      chat: {
        id: row.id,
        type: row.type,
        name: row.name,
        participant:
          row.participant_id === null
            ? null
            : { id: row.participant_id, displayName: row.participant_name },
        memberCount: row.member_count,
        createdAt: row.created_at.toISOString(),
      },
    }));
  }
}
