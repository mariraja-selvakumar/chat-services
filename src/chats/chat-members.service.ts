import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { UsersService } from '../users/users.service';
import { MAX_GROUP_MEMBERS } from './chat-limits';
import { MemberListDto, MemberResponseDto } from './dto/member-response.dto';
import { ChatMember } from './entities/chat-member.entity';
import { Chat } from './entities/chat.entity';

@Injectable()
export class ChatMembersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly usersService: UsersService,
  ) {}

  async list(chatId: string): Promise<MemberListDto> {
    const members = await this.dataSource.query<
      (Pick<ChatMember, 'userId' | 'role' | 'joinedAt'> & {
        displayName: string;
      })[]
    >(
      `SELECT m.user_id AS "userId", u.display_name AS "displayName",
              m.role, m.joined_at AS "joinedAt"
         FROM chat_members m
         JOIN users u ON u.id = m.user_id
        WHERE m.chat_id = $1
        ORDER BY m.joined_at, m.user_id`,
      [chatId],
    );

    return {
      items: members.map((member) =>
        this.toResponse(member, member.displayName),
      ),
    };
  }

  add(
    chatId: string,
    callerId: string,
    userId: string,
  ): Promise<MemberResponseDto> {
    return this.changeGroup(chatId, callerId, async (manager, caller) => {
      if (caller.role !== 'admin') {
        throw new ForbiddenException('Only the group admin can add members');
      }
      // Same connection: waiting for another one here could exhaust the pool.
      const user = await this.usersService.findPublic(userId, manager);
      if (!user) throw new NotFoundException('User not found');

      if (await manager.existsBy(ChatMember, { chatId, userId })) {
        throw new ConflictException('Already a member');
      }
      const count = await manager.countBy(ChatMember, { chatId });
      if (count >= MAX_GROUP_MEMBERS) {
        throw new ConflictException(
          `A group has at most ${MAX_GROUP_MEMBERS} members`,
        );
      }

      // Not now(): that is when the transaction began, before it waited for
      // the lock, and would reveal messages sent in between.
      const [{ now }] = await manager.query<{ now: Date }[]>(
        'SELECT clock_timestamp() AS now',
      );
      const member = {
        chatId,
        userId,
        role: 'member' as const,
        joinedAt: now,
        historyFrom: now,
      };
      await manager.insert(ChatMember, { ...member });
      return this.toResponse(member, user.displayName);
    });
  }

  /** Removes a member, or lets the caller leave. */
  remove(chatId: string, callerId: string, userId: string): Promise<void> {
    return this.changeGroup(chatId, callerId, async (manager, caller) => {
      if (userId !== callerId && caller.role !== 'admin') {
        throw new ForbiddenException(
          'Only the group admin can remove other members',
        );
      }
      const target = await manager.findOneBy(ChatMember, { chatId, userId });
      if (!target) throw new NotFoundException('Member not found');

      await manager.delete(ChatMember, { chatId, userId });
      if (target.role === 'admin') {
        await this.promoteLongestStanding(manager, chatId);
      }
    });
  }

  /**
   * Runs a membership change while holding a lock on the chat row, so that the
   * member limit and the single admin hold under concurrent requests.
   */
  private changeGroup<T>(
    chatId: string,
    callerId: string,
    change: (manager: EntityManager, caller: ChatMember) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const chat = await manager.findOne(Chat, {
        where: { id: chatId },
        lock: { mode: 'pessimistic_write' },
      });
      // Checked again under the lock: the caller may just have been removed.
      const caller = await manager.findOneBy(ChatMember, {
        chatId,
        userId: callerId,
      });
      if (!chat || !caller) throw new NotFoundException('Chat not found');
      if (chat.type !== 'group') {
        throw new BadRequestException('Only group members can be changed');
      }
      return change(manager, caller);
    });
  }

  private async promoteLongestStanding(
    manager: EntityManager,
    chatId: string,
  ): Promise<void> {
    const next = await manager.findOne(ChatMember, {
      where: { chatId },
      order: { joinedAt: 'ASC', userId: 'ASC' },
    });
    // Nobody left: the group stays, but is unreachable.
    if (!next) return;

    await manager.update(
      ChatMember,
      { chatId, userId: next.userId },
      { role: 'admin' },
    );
  }

  private toResponse(
    member: Pick<ChatMember, 'userId' | 'role' | 'joinedAt'>,
    displayName: string,
  ): MemberResponseDto {
    return {
      userId: member.userId,
      displayName,
      role: member.role,
      joinedAt: member.joinedAt.toISOString(),
    };
  }
}
