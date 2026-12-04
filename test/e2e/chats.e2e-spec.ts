import { randomUUID } from 'node:crypto';

import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import type { ChatResponseDto } from '../../src/chats/dto/chat-response.dto';
import type { MemberResponseDto } from '../../src/chats/dto/member-response.dto';
import { createApp } from '../setup/create-app';
import { emptyTables, prepareTestDatabase } from '../setup/test-database';

interface TestUser {
  id: string;
  token: string;
  name: string;
}

describe('Chats (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let a: TestUser;
  let b: TestUser;
  let c: TestUser;

  beforeAll(async () => {
    app = await createApp({
      override: (builder) =>
        builder
          .overrideGuard(ThrottlerGuard)
          .useValue({ canActivate: () => true }),
    });
    dataSource = app.get<DataSource>(getDataSourceToken());
    await prepareTestDatabase(dataSource);
  });

  beforeEach(async () => {
    a = await createUser('Asha');
    b = await createUser('Bala');
    c = await createUser('Chen');
  });

  afterEach(async () => {
    await emptyTables(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => request(app.getHttpServer());

  async function createUser(name: string): Promise<TestUser> {
    const credentials = {
      email: `${name.toLowerCase()}@example.test`,
      password: 'a long password',
    };
    await server()
      .post('/auth/register')
      .send({ ...credentials, displayName: name })
      .expect(201);
    const login = await server()
      .post('/auth/login')
      .send(credentials)
      .expect(200);
    const body = login.body as { userId: string; accessToken: string };
    return { id: body.userId, token: body.accessToken, name };
  }

  function as(user: TestUser | null) {
    const sign = (call: request.Test) =>
      user ? call.set('Authorization', `Bearer ${user.token}`) : call;
    return {
      create: (body: object) => sign(server().post('/chat/create').send(body)),
      members: (chatId: string) =>
        sign(server().get(`/chat/${chatId}/members`)),
      add: (chatId: string, userId: unknown) =>
        sign(server().post(`/chat/${chatId}/members`).send({ userId })),
      remove: (chatId: string, userId: string) =>
        sign(server().delete(`/chat/${chatId}/members/${userId}`)),
      chats: (userId: string) => sign(server().get(`/user/${userId}/chats`)),
    };
  }

  async function createChat(
    creator: TestUser,
    body: object,
  ): Promise<ChatResponseDto> {
    const response = await as(creator).create(body).expect(201);
    return response.body as ChatResponseDto;
  }

  const direct = (participantId: string) => ({
    type: 'direct',
    participantId,
  });
  const group = (...users: TestUser[]) => ({
    type: 'group',
    name: 'Team',
    participantIds: users.map((user) => user.id),
  });

  async function memberRoles(chatId: string, viewer: TestUser) {
    const response = await as(viewer).members(chatId).expect(200);
    const { items } = response.body as { items: MemberResponseDto[] };
    return items.map((item) => [item.displayName, item.role]);
  }

  describe('POST /chat/create (direct and self)', () => {
    it('creates a chat, then returns it to either side', async () => {
      const chat = await createChat(a, direct(b.id));
      expect(chat).toEqual({
        id: expect.any(String) as string,
        type: 'direct',
        name: null,
        participant: { id: b.id, displayName: 'Bala' },
        memberCount: 2,
        createdAt: expect.any(String) as string,
      });

      await as(a).create(direct(b.id)).expect(200, chat);
      await as(a).create(direct(b.id.toUpperCase())).expect(200, chat);
      const other = await as(b).create(direct(a.id)).expect(200);
      expect(other.body).toMatchObject({
        id: chat.id,
        participant: { id: a.id },
      });
    });

    it('creates one self chat', async () => {
      const chat = await createChat(a, direct(a.id));

      expect(chat).toMatchObject({
        participant: { id: a.id, displayName: 'Asha' },
        memberCount: 1,
      });
      await as(a).create(direct(a.id.toUpperCase())).expect(200, chat);
    });

    it('answers 404 for an unknown participant and creates nothing', async () => {
      await as(a).create(direct(randomUUID())).expect(404, {
        statusCode: 404,
        message: 'User not found',
        error: 'Not Found',
      });

      await as(a).chats(a.id).expect(200, { items: [] });
    });
  });

  describe('POST /chat/create (group)', () => {
    it('creates a new group every time', async () => {
      const first = await createChat(a, {
        ...group(b, c),
        name: '  Project team  ',
      });
      expect(first).toMatchObject({
        type: 'group',
        name: 'Project team',
        participant: null,
        memberCount: 3,
      });

      const second = await createChat(a, group(b, c));
      expect(second.id).not.toBe(first.id);
    });

    it('accepts 99 other members and rejects 100', async () => {
      const rows = await dataSource.query<{ id: string }[]>(
        `INSERT INTO users (email, password_hash, display_name)
         SELECT 'bulk' || n || '@example.test', 'hash', 'Bulk'
           FROM generate_series(1, 100) AS n
         RETURNING id`,
      );
      const ids = rows.map((row) => row.id);
      const body = (participantIds: string[]) => ({
        type: 'group',
        name: 'Big',
        participantIds,
      });

      await as(a).create(body(ids)).expect(400);
      const chat = await createChat(a, body(ids.slice(0, 99)));
      expect(chat.memberCount).toBe(100);
      await as(a).add(chat.id, ids[99]).expect(409);
    });

    it('creates nothing if any participant is unknown', async () => {
      await as(a)
        .create({ ...group(b), participantIds: [b.id, randomUUID()] })
        .expect(404);

      await as(a).chats(a.id).expect(200, { items: [] });
    });
  });

  it.each([
    ['no type', () => ({ participantId: b.id })],
    ['an unknown type', () => ({ type: 'channel', participantId: b.id })],
    ['a direct chat without a participant', () => ({ type: 'direct' })],
    ['a participant that is not a UUID', () => direct('bala')],
    ['a direct chat with a name', () => ({ ...direct(b.id), name: 'x' })],
    ['a direct chat with a null name', () => ({ ...direct(b.id), name: null })],
    [
      'a direct chat with participantIds',
      () => ({ ...direct(b.id), participantIds: [c.id] }),
    ],
    [
      'a group with participantId',
      () => ({ ...group(b), participantId: c.id }),
    ],
    ['a group without a name', () => ({ ...group(b), name: undefined })],
    ['a group with a blank name', () => ({ ...group(b), name: '  ' })],
    [
      'a group with a long name',
      () => ({ ...group(b), name: 'x'.repeat(101) }),
    ],
    ['a group name with NUL', () => ({ ...group(b), name: 'a\u0000' })],
    ['a group without members', () => group()],
    ['duplicate members', () => group(b, b)],
    [
      'duplicate members in different case',
      () => ({ ...group(b), participantIds: [b.id, b.id.toUpperCase()] }),
    ],
    ['the creator as a member', () => group(a, b)],
    [
      'the creator in upper case',
      () => ({ ...group(b), participantIds: [a.id.toUpperCase()] }),
    ],
    [
      'members that are not a list',
      () => ({ ...group(), participantIds: 'x' }),
    ],
    [
      'a member that is not a UUID',
      () => ({ ...group(), participantIds: [1] }),
    ],
    ['an unknown property', () => ({ ...direct(b.id), createdBy: c.id })],
  ])('answers 400 to %s', async (_case, body) => {
    await as(a).create(body()).expect(400);
  });

  describe('group members', () => {
    let chatId: string;

    beforeEach(async () => {
      ({ id: chatId } = await createChat(a, group(b)));
    });

    it('lists members to any member', async () => {
      const response = await as(b).members(chatId).expect(200);

      const { items } = response.body as { items: MemberResponseDto[] };
      expect(items).toHaveLength(2);
      expect(items).toContainEqual({
        userId: a.id,
        displayName: 'Asha',
        role: 'admin',
        joinedAt: expect.any(String) as string,
      });
      expect(JSON.stringify(items)).not.toContain('example.test');
    });

    it('lets the admin add and remove', async () => {
      const added = await as(a).add(chatId, c.id.toUpperCase()).expect(201);
      expect(added.body).toMatchObject({
        userId: c.id,
        displayName: 'Chen',
        role: 'member',
      });
      await as(a).add(chatId, c.id).expect(409);

      await as(a).remove(chatId, c.id.toUpperCase()).expect(204);
      await as(a).remove(chatId, c.id).expect(404);
      await as(c).members(chatId).expect(404);
    });

    it('refuses admin actions to a member', async () => {
      await as(b).add(chatId, c.id).expect(403);
      await as(b).remove(chatId, a.id).expect(403);
    });

    it('hides the chat from outsiders', async () => {
      const notFound = {
        statusCode: 404,
        message: 'Chat not found',
        error: 'Not Found',
      };

      await as(c).members(chatId).expect(404, notFound);
      await as(c).add(chatId, c.id).expect(404, notFound);
      await as(c).remove(chatId, b.id).expect(404, notFound);
      await as(c).remove(chatId, c.id).expect(404, notFound);
      await as(a).members(randomUUID()).expect(404, notFound);
    });

    it('hands the group to the longest-standing member', async () => {
      await as(a).add(chatId, c.id).expect(201);

      await as(a).remove(chatId, a.id).expect(204);

      await expect(memberRoles(chatId, b)).resolves.toEqual([
        ['Bala', 'admin'],
        ['Chen', 'member'],
      ]);
      await as(a).members(chatId).expect(404);
    });

    it('keeps an emptied group that nobody can reach', async () => {
      await as(b).remove(chatId, b.id).expect(204);
      await as(a).remove(chatId, a.id).expect(204);

      await as(a).members(chatId).expect(404);
      await as(a).chats(a.id).expect(200, { items: [] });
    });

    it('accepts a chat ID in upper case', async () => {
      await as(a).members(chatId.toUpperCase()).expect(200);
    });

    it('answers 404 when adding an unknown user', async () => {
      await as(a).add(chatId, randomUUID()).expect(404);
    });

    it('answers 400 to malformed IDs', async () => {
      await as(a).members('abc').expect(400);
      await as(a).add('abc', c.id).expect(400);
      await as(a).add(chatId, 'chen').expect(400);
      await as(a).add(chatId, undefined).expect(400);
      await as(a).remove(chatId, 'chen').expect(400);
    });
  });

  it.each(['direct', 'self'])(
    'refuses member changes on a %s chat',
    async (kind) => {
      const other = kind === 'self' ? a : b;
      const { id } = await createChat(a, direct(other.id));

      await as(a).add(id, c.id).expect(400);
      await as(a).remove(id, a.id).expect(400);
      await as(a).members(id).expect(200);
    },
  );

  describe('GET /user/:userId/chats', () => {
    it('lists the chats of the caller, newest first', async () => {
      const first = await createChat(a, direct(b.id));
      const second = await createChat(b, group(c));
      await createChat(b, direct(c.id));
      const third = await createChat(a, direct(a.id));
      await as(b).add(second.id, a.id).expect(201);

      const response = await as(a).chats(a.id.toUpperCase()).expect(200);

      const { items } = response.body as { items: ChatResponseDto[] };
      // The group counts from when the caller was added to it.
      expect(items.map((item) => item.id)).toEqual([
        second.id,
        third.id,
        first.id,
      ]);
      expect(items[2]).toEqual(
        Object.assign(
          { lastMessage: null, participantLastSeenAt: null },
          first,
        ),
      );
      expect(items[0]).toMatchObject({ participant: null, memberCount: 3 });
    });

    it('answers 200 with nothing for a new user', async () => {
      await as(c).chats(c.id).expect(200, { items: [] });
    });

    it("refuses another user's list", async () => {
      await as(b).chats(a.id).expect(403);
      await as(b).chats(randomUUID()).expect(403);
    });

    it('answers 400 to a malformed user ID', async () => {
      await as(a).chats('me').expect(400);
    });
  });

  it('requires a token on every chat route', async () => {
    const { id } = await createChat(a, group(b));
    const nobody = as(null);

    await nobody.create(direct(b.id)).expect(401);
    await nobody.members(id).expect(401);
    await nobody.members('abc').expect(401);
    await nobody.add(id, c.id).expect(401);
    await nobody.remove(id, b.id).expect(401);
    await nobody.chats(a.id).expect(401);
  });

  it('answers 503 when the database is unavailable', async () => {
    jest.spyOn(dataSource, 'query').mockRejectedValueOnce(
      Object.assign(new Error('connect ECONNREFUSED'), {
        code: 'ECONNREFUSED',
      }),
    );

    await as(a).chats(a.id).expect(503, {
      statusCode: 503,
      message: 'Service temporarily unavailable',
      error: 'Service Unavailable',
    });
  });
});
