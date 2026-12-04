import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { RefreshToken } from '../../src/auth/entities/refresh-token.entity';
import { ChatMember } from '../../src/chats/entities/chat-member.entity';
import { Chat } from '../../src/chats/entities/chat.entity';
import { validateDatabaseEnvironment } from '../../src/config/environment';
import { buildDataSourceOptions } from '../../src/database/database.options';
import { User } from '../../src/users/entities/user.entity';

const TABLES = ['chat_members', 'chats', 'refresh_tokens', 'users'];

describe('Database schema (integration)', () => {
  // test/setup/require-test-database.ts has already verified this is a test DB.
  const dataSource = new DataSource(
    buildDataSourceOptions(validateDatabaseEnvironment(process.env)),
  );

  beforeAll(async () => {
    await dataSource.initialize();
    await dataSource.dropDatabase();
    await dataSource.runMigrations();
  });

  afterEach(async () => {
    await dataSource.query(`TRUNCATE ${TABLES.join(', ')} CASCADE`);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  async function existingTables(): Promise<string[]> {
    const rows = await dataSource.query<{ tablename: string }[]>(
      `SELECT tablename FROM pg_tables
       WHERE schemaname = current_schema() AND tablename = ANY($1)
       ORDER BY tablename`,
      [TABLES],
    );
    return rows.map((row) => row.tablename);
  }

  function violates(constraint: string): object {
    return { driverError: { constraint } };
  }

  function createUser(email = `${randomUUID()}@example.test`): Promise<User> {
    return dataSource
      .getRepository(User)
      .save({ email, passwordHash: 'hash', displayName: 'Test user' });
  }

  async function insertChat(values: Partial<Chat>): Promise<string> {
    // insert() writes the generated id into its argument, so pass a copy.
    const result = await dataSource.getRepository(Chat).insert({ ...values });
    return (result.identifiers[0] as { id: string }).id;
  }

  async function createGroup(owner: User): Promise<string> {
    return insertChat({ type: 'group', name: 'Team', createdById: owner.id });
  }

  function addMember(
    chatId: string,
    userId: string,
    role: ChatMember['role'] = 'member',
  ): Promise<unknown> {
    return dataSource.getRepository(ChatMember).insert({
      chatId,
      userId,
      role,
    });
  }

  function addToken(userId: string, tokenHash: string): Promise<unknown> {
    return dataSource.getRepository(RefreshToken).insert({
      userId,
      sessionId: randomUUID(),
      tokenHash,
      expiresAt: new Date(Date.now() + 60_000),
    });
  }

  describe('migrations', () => {
    it('produce exactly the schema the entities describe', async () => {
      const pending = await dataSource.driver.createSchemaBuilder().log();

      expect(pending.upQueries).toEqual([]);
    });

    it('can be reverted and applied again', async () => {
      for (let i = 0; i < dataSource.migrations.length; i += 1) {
        await dataSource.undoLastMigration();
      }
      await expect(existingTables()).resolves.toEqual([]);

      await dataSource.runMigrations();
      await expect(existingTables()).resolves.toEqual(TABLES);
    });
  });

  describe('users', () => {
    it('generates the id and timestamps', async () => {
      const user = await createUser();

      expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(user.createdAt).toBeInstanceOf(Date);
      expect(user.updatedAt).toBeInstanceOf(Date);
    });

    it('rejects a duplicate email', async () => {
      await createUser('a@example.test');

      await expect(createUser('a@example.test')).rejects.toMatchObject(
        violates('uq_users_email'),
      );
    });

    it('rejects an email that is not lowercase', async () => {
      await expect(createUser('A@example.test')).rejects.toMatchObject(
        violates('chk_users_email_lowercase'),
      );
    });

    it('does not load the password hash by default', async () => {
      const { id } = await createUser();

      const loaded = await dataSource.getRepository(User).findOneByOrFail({
        id,
      });

      expect(loaded.passwordHash).toBeUndefined();
    });
  });

  describe('chats', () => {
    it('allows one direct chat per direct_key', async () => {
      const { id } = await createUser();
      const chat = {
        type: 'direct',
        directKey: `${id}:${id}`,
        createdById: id,
      } as const;
      await insertChat(chat);

      await expect(insertChat(chat)).rejects.toMatchObject(
        violates('uq_chats_direct_key'),
      );
    });

    it('allows any number of groups, which have no direct_key', async () => {
      const owner = await createUser();

      await createGroup(owner);
      await createGroup(owner);

      await expect(dataSource.getRepository(Chat).count()).resolves.toBe(2);
    });

    it.each([
      ['a direct chat without a key', { type: 'direct' as const }],
      [
        'a direct chat with a name',
        { type: 'direct' as const, directKey: 'k', name: 'Nope' },
      ],
      ['a group without a name', { type: 'group' as const }],
      [
        'a group with a key',
        { type: 'group' as const, name: 'Team', directKey: 'k' },
      ],
    ])('rejects %s', async (_case, values) => {
      const { id } = await createUser();

      await expect(
        insertChat({ ...values, createdById: id }),
      ).rejects.toMatchObject(violates('chk_chats_shape'));
    });

    it('rejects an unknown type', async () => {
      const { id } = await createUser();

      // Both type checks fail; PostgreSQL reports one of them.
      await expect(
        insertChat({ type: 'channel' as Chat['type'], createdById: id }),
      ).rejects.toMatchObject({ driverError: { code: '23514' } });
    });

    it('requires an existing creator', async () => {
      await expect(
        insertChat({ type: 'group', name: 'Team', createdById: randomUUID() }),
      ).rejects.toMatchObject(violates('fk_chats_created_by'));
    });
  });

  describe('chat_members', () => {
    it('defaults to a member with full history', async () => {
      const user = await createUser();
      const chatId = await createGroup(user);
      await dataSource
        .getRepository(ChatMember)
        .insert({ chatId, userId: user.id });

      const member = await dataSource
        .getRepository(ChatMember)
        .findOneByOrFail({ chatId, userId: user.id });

      expect(member).toMatchObject({ role: 'member', historyFrom: null });
      expect(member.joinedAt).toBeInstanceOf(Date);
    });

    it('rejects the same member twice', async () => {
      const user = await createUser();
      const chatId = await createGroup(user);
      await addMember(chatId, user.id);

      await expect(addMember(chatId, user.id)).rejects.toMatchObject(
        violates('pk_chat_members'),
      );
    });

    it('allows only one admin per chat', async () => {
      const [first, second] = [await createUser(), await createUser()];
      const chatId = await createGroup(first);
      const otherChatId = await createGroup(second);
      await addMember(chatId, first.id, 'admin');
      await addMember(otherChatId, second.id, 'admin');
      await expect(addMember(chatId, second.id)).resolves.toBeDefined();

      await expect(
        dataSource
          .getRepository(ChatMember)
          .update({ chatId, userId: second.id }, { role: 'admin' }),
      ).rejects.toMatchObject(violates('uq_chat_members_admin'));
    });

    it('rejects an unknown role', async () => {
      const user = await createUser();
      const chatId = await createGroup(user);

      await expect(
        addMember(chatId, user.id, 'owner' as ChatMember['role']),
      ).rejects.toMatchObject(violates('chk_chat_members_role'));
    });

    it('requires an existing chat and user', async () => {
      const user = await createUser();
      const chatId = await createGroup(user);

      await expect(addMember(randomUUID(), user.id)).rejects.toMatchObject(
        violates('fk_chat_members_chat'),
      );
      await expect(addMember(chatId, randomUUID())).rejects.toMatchObject(
        violates('fk_chat_members_user'),
      );
    });

    it('is removed together with its chat', async () => {
      const user = await createUser();
      const chatId = await createGroup(user);
      await addMember(chatId, user.id);

      await dataSource.getRepository(Chat).delete({ id: chatId });

      await expect(dataSource.getRepository(ChatMember).count()).resolves.toBe(
        0,
      );
    });

    it('prevents deleting a user who is still a member', async () => {
      const owner = await createUser();
      const member = await createUser();
      await addMember(await createGroup(owner), member.id);

      await expect(
        dataSource.getRepository(User).delete({ id: member.id }),
      ).rejects.toMatchObject(violates('fk_chat_members_user'));
    });
  });

  describe('refresh_tokens', () => {
    const hash = 'a'.repeat(64);

    it('rejects a duplicate token hash', async () => {
      const { id } = await createUser();
      await addToken(id, hash);

      await expect(addToken(id, hash)).rejects.toMatchObject(
        violates('uq_refresh_tokens_token_hash'),
      );
    });

    it('is removed together with its user', async () => {
      const { id } = await createUser();
      await addToken(id, hash);

      await dataSource.getRepository(User).delete({ id });

      await expect(
        dataSource.getRepository(RefreshToken).count(),
      ).resolves.toBe(0);
    });
  });

  it('refuses an undefined condition instead of matching every row', async () => {
    await createUser();

    await expect(
      dataSource.getRepository(User).findOneBy({ id: undefined }),
    ).rejects.toThrow();
  });
});
