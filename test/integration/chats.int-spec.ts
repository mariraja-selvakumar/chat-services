import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

import { ChatMembersService } from '../../src/chats/chat-members.service';
import { ChatsService } from '../../src/chats/chats.service';
import { ChatMember } from '../../src/chats/entities/chat-member.entity';
import { Chat } from '../../src/chats/entities/chat.entity';
import { validateDatabaseEnvironment } from '../../src/config/environment';
import { buildDataSourceOptions } from '../../src/database/database.options';
import { User } from '../../src/users/entities/user.entity';
import { UsersModule } from '../../src/users/users.module';
import { UsersService } from '../../src/users/users.service';
import { emptyTables, prepareTestDatabase } from '../setup/test-database';

describe('Chats (integration)', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  let chats: ChatsService;
  let members: ChatMembersService;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot(
          buildDataSourceOptions(validateDatabaseEnvironment(process.env)),
        ),
        UsersModule,
      ],
      providers: [ChatsService, ChatMembersService],
    }).compile();
    dataSource = moduleRef.get<DataSource>(getDataSourceToken());
    chats = moduleRef.get(ChatsService);
    members = moduleRef.get(ChatMembersService);
    await prepareTestDatabase(dataSource);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await emptyTables(dataSource);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  async function createUsers(count: number): Promise<string[]> {
    const result = await dataSource.getRepository(User).insert(
      Array.from({ length: count }, (_, i) => ({
        email: `user${i}@example.test`,
        passwordHash: 'hash',
        displayName: `User ${i}`,
      })),
    );
    return result.identifiers.map((row) => row.id as string);
  }

  async function createGroup(
    admin: string,
    participantIds: string[],
  ): Promise<string> {
    const { chat } = await chats.create(admin, {
      type: 'group',
      name: 'Team',
      participantIds,
    });
    return chat.id;
  }

  const membersOf = (chatId: string) =>
    dataSource.getRepository(ChatMember).findBy({ chatId });
  const adminsOf = async (chatId: string) =>
    (await membersOf(chatId))
      .filter((member) => member.role === 'admin')
      .map((member) => member.userId);

  describe('direct chats', () => {
    it.each([
      ['a pair, asked from both sides', 1],
      ['a self chat', 0],
    ])('creates one chat for %s at once', async (_case, other) => {
      const ids = await createUsers(2);
      const first = ids[0];
      const second = ids[other];

      const results = await Promise.all(
        Array.from({ length: 12 }, (_, i) => {
          const [from, to] = i % 2 ? [second, first] : [first, second];
          return chats.create(from, { type: 'direct', participantId: to });
        }),
      );

      expect(new Set(results.map((result) => result.chat.id)).size).toBe(1);
      expect(results.filter((result) => result.created)).toHaveLength(1);
      await expect(dataSource.getRepository(Chat).count()).resolves.toBe(1);
      await expect(membersOf(results[0].chat.id)).resolves.toHaveLength(
        other ? 2 : 1,
      );
    });
  });

  it('creates nothing when inserting a member fails', async () => {
    const [creator] = await createUsers(1);
    jest.spyOn(moduleRef.get(UsersService), 'allExist').mockResolvedValue(true);

    // The foreign key refuses the second member.
    await expect(
      createGroup(creator, ['00000000-0000-4000-8000-000000000000']),
    ).rejects.toMatchObject({
      driverError: { constraint: 'fk_chat_members_user' },
    });
    await expect(dataSource.getRepository(Chat).count()).resolves.toBe(0);
  });

  it('gives founders full history and later members none', async () => {
    const [admin, founder, later] = await createUsers(3);
    const chatId = await createGroup(admin, [founder]);

    const added = await members.add(chatId, admin, later);

    const rows = await membersOf(chatId);
    const byUser = new Map(rows.map((row) => [row.userId, row]));
    expect(byUser.get(admin)?.historyFrom).toBeNull();
    expect(byUser.get(founder)?.historyFrom).toBeNull();
    const newest = byUser.get(later)!;
    expect(newest.historyFrom?.toISOString()).toBe(added.joinedAt);
    expect(newest.joinedAt.toISOString()).toBe(added.joinedAt);
  });

  it('starts a new history when someone is added again', async () => {
    const [admin, member] = await createUsers(2);
    const chatId = await createGroup(admin, [member]);
    await members.remove(chatId, admin, member);

    await members.add(chatId, admin, member);

    const row = await dataSource
      .getRepository(ChatMember)
      .findOneByOrFail({ chatId, userId: member });
    expect(row.historyFrom).toBeInstanceOf(Date);
  });

  it('lists only the chats of the user, seen from their side', async () => {
    const [me, friend, stranger] = await createUsers(3);
    await chats.create(me, { type: 'direct', participantId: friend });
    await chats.create(me, { type: 'direct', participantId: me });
    await createGroup(friend, [me, stranger]);
    await chats.create(friend, { type: 'direct', participantId: stranger });

    const mine = await chats.listForUser(me);

    expect(
      mine
        .map(({ chat }) => [
          chat.type,
          chat.name,
          chat.participant?.id ?? null,
          chat.memberCount,
        ])
        .sort((a, b) => String(a).localeCompare(String(b))),
    ).toEqual(
      [
        ['direct', null, friend, 2],
        ['direct', null, me, 1],
        ['group', 'Team', null, 3],
      ].sort((a, b) => String(a).localeCompare(String(b))),
    );
    const theirs = await chats.listForUser(friend);
    expect(theirs.map(({ chat }) => chat.participant?.id)).toEqual(
      expect.arrayContaining([me, stranger]),
    );
  });

  describe('concurrent membership changes', () => {
    it('never exceeds 100 members', async () => {
      const ids = await createUsers(110);
      const [admin] = ids;
      const chatId = await createGroup(admin, ids.slice(1, 98));

      // More requests than the connection pool holds.
      const results = await Promise.allSettled(
        ids.slice(98).map((id) => members.add(chatId, admin, id)),
      );

      const added = results.filter((result) => result.status === 'fulfilled');
      expect(added).toHaveLength(2);
      for (const result of results) {
        if (result.status === 'rejected') {
          expect(result.reason).toBeInstanceOf(ConflictException);
        }
      }
      await expect(membersOf(chatId)).resolves.toHaveLength(100);
    });

    it('adds the same user only once', async () => {
      const [admin, member, extra] = await createUsers(3);
      const chatId = await createGroup(admin, [member]);

      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () => members.add(chatId, admin, extra)),
      );

      expect(
        results.filter((result) => result.status === 'fulfilled'),
      ).toHaveLength(1);
      for (const result of results) {
        if (result.status === 'rejected') {
          expect(result.reason).toBeInstanceOf(ConflictException);
        }
      }
    });

    it('keeps exactly one admin when leaving and adding collide', async () => {
      const [admin, second, extra] = await createUsers(3);

      for (let attempt = 0; attempt < 15; attempt += 1) {
        const chatId = await createGroup(admin, [second]);

        await Promise.allSettled([
          members.remove(chatId, admin, admin),
          members.add(chatId, admin, extra),
        ]);

        await expect(adminsOf(chatId)).resolves.toEqual([second]);
      }
    });

    it('keeps one admin when the admin and the next in line leave', async () => {
      const [admin, second, third] = await createUsers(3);

      for (let attempt = 0; attempt < 15; attempt += 1) {
        const chatId = await createGroup(admin, [second, third]);

        await Promise.all([
          members.remove(chatId, admin, admin),
          members.remove(chatId, second, second),
        ]);

        await expect(adminsOf(chatId)).resolves.toEqual([third]);
      }
    });

    it('leaves an empty group when everyone leaves at once', async () => {
      const ids = await createUsers(5);
      const chatId = await createGroup(ids[0], ids.slice(1));

      await Promise.all(ids.map((id) => members.remove(chatId, id, id)));

      await expect(membersOf(chatId)).resolves.toEqual([]);
      await expect(dataSource.getRepository(Chat).count()).resolves.toBe(1);
    });
  });

  it('promotes by join time, not by user ID', async () => {
    const ids = (await createUsers(3)).sort();
    const [earliestId, middle, admin] = ids;
    const chatId = await createGroup(admin, [middle]);
    await members.add(chatId, admin, earliestId);

    await members.remove(chatId, admin, admin);

    await expect(adminsOf(chatId)).resolves.toEqual([middle]);
  });

  describe('changes that wait for the chat lock', () => {
    /** Holds the chat row, so that a membership change has to wait. */
    async function whileChatIsLocked<T>(
      chatId: string,
      change: () => Promise<T>,
      meanwhile: (holder: QueryRunner) => Promise<void>,
    ): Promise<{ result: Promise<T> }> {
      const holder = dataSource.createQueryRunner();
      await holder.startTransaction();
      try {
        await holder.query('SELECT id FROM chats WHERE id = $1 FOR UPDATE', [
          chatId,
        ]);
        const pending = change();
        // The caller looks at the outcome; do not report it as unhandled.
        pending.catch(() => undefined);
        await untilSomethingWaitsForALock();
        await meanwhile(holder);
        await holder.commitTransaction();
        return { result: pending };
      } finally {
        if (holder.isTransactionActive) await holder.rollbackTransaction();
        await holder.release();
      }
    }

    async function untilSomethingWaitsForALock(): Promise<void> {
      for (let attempt = 0; attempt < 200; attempt++) {
        const rows = await dataSource.query<unknown[]>(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        if (rows.length > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error('Nothing waited for the lock');
    }

    it('starts a new history after the wait, not before it', async () => {
      const [admin, member, later] = await createUsers(3);
      const chatId = await createGroup(admin, [member]);
      let duringWait = new Date(0);

      const { result } = await whileChatIsLocked(
        chatId,
        () => members.add(chatId, admin, later),
        async (holder) => {
          const rows = (await holder.query(
            'SELECT clock_timestamp() AS now',
          )) as {
            now: Date;
          }[];
          duringWait = rows[0].now;
          // So that the two times differ by more than a millisecond.
          await new Promise((resolve) => setTimeout(resolve, 20));
        },
      );

      // A message sent during the wait must stay hidden from the new member.
      const { joinedAt } = await result;
      expect(Date.parse(joinedAt)).toBeGreaterThan(duringWait.getTime());
    });

    it('checks the caller again after the wait', async () => {
      const [admin, member, later] = await createUsers(3);
      const chatId = await createGroup(admin, [member]);

      const { result } = await whileChatIsLocked(
        chatId,
        () => members.add(chatId, admin, later),
        async (holder) => {
          await holder.query(
            'DELETE FROM chat_members WHERE chat_id = $1 AND user_id = $2',
            [chatId, admin],
          );
        },
      );

      await expect(result).rejects.toBeInstanceOf(NotFoundException);
      await expect(membersOf(chatId)).resolves.toHaveLength(1);
    });
  });
});
