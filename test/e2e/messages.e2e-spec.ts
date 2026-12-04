import { randomUUID } from 'node:crypto';

import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import { MessageStore } from '../../src/messaging/message.store';
import type {
  MessageListDto,
  MessageResponseDto,
} from '../../src/messaging/dto/message-response.dto';
import type { ChatListDto } from '../../src/user-chats/dto/chat-list.dto';
import { createApp } from '../setup/create-app';
import { emptyTables, prepareTestDatabase } from '../setup/test-database';
import { emptyFirestore } from '../setup/test-firestore';

interface TestUser {
  id: string;
  token: string;
}

describe('Messages (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let a: TestUser;
  let b: TestUser;
  let c: TestUser;
  let chatId: string;

  beforeAll(async () => {
    app = await createApp({
      override: (builder) =>
        builder
          .overrideGuard(ThrottlerGuard)
          .useValue({ canActivate: () => true }),
    });
    dataSource = app.get<DataSource>(getDataSourceToken());
    await prepareTestDatabase(dataSource);
    await emptyFirestore();
  });

  beforeEach(async () => {
    a = await createUser('asha');
    b = await createUser('bala');
    c = await createUser('chen');
    chatId = await createChat(a, { type: 'direct', participantId: b.id });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await emptyTables(dataSource);
    await emptyFirestore();
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => request(app.getHttpServer());
  const bearer = (user: TestUser) => `Bearer ${user.token}`;

  async function createUser(name: string): Promise<TestUser> {
    const credentials = {
      email: `${name}@example.test`,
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
    return { id: body.userId, token: body.accessToken };
  }

  async function createChat(creator: TestUser, body: object): Promise<string> {
    const response = await server()
      .post('/chat/create')
      .set('Authorization', bearer(creator))
      .send(body)
      .expect(201);
    return (response.body as { id: string }).id;
  }

  const post = (user: TestUser, chat: string, body: object) =>
    server()
      .post(`/chat/${chat}/message/send`)
      .set('Authorization', bearer(user))
      .send(body);

  const get = (user: TestUser, chat: string, query = '') =>
    server()
      .get(`/chat/${chat}/messages${query}`)
      .set('Authorization', bearer(user));

  async function send(
    user: TestUser,
    content: string,
    chat = chatId,
  ): Promise<MessageResponseDto> {
    const response = await post(user, chat, { content }).expect(201);
    return response.body as MessageResponseDto;
  }

  async function list(
    user: TestUser,
    query = '',
    chat = chatId,
  ): Promise<MessageListDto> {
    const response = await get(user, chat, query).expect(200);
    return response.body as MessageListDto;
  }

  const contents = (page: MessageListDto) =>
    page.items.map((message) => message.content);

  async function chatList(user: TestUser): Promise<ChatListDto['items']> {
    const response = await server()
      .get(`/user/${user.id}/chats`)
      .set('Authorization', bearer(user))
      .expect(200);
    return (response.body as ChatListDto).items;
  }

  describe('POST /chat/:chatId/message/send', () => {
    it('stores a message from the caller', async () => {
      const message = await send(a, '  Hello!  ');

      expect(message).toEqual({
        id: expect.stringMatching(/^[A-Za-z0-9]{20}$/) as string,
        chatId,
        senderId: a.id,
        content: '  Hello!  ',
        createdAt: expect.any(String) as string,
        readBy: {},
      });
      expect(new Date(message.createdAt).toISOString()).toBe(message.createdAt);
      await expect(list(b)).resolves.toEqual({
        items: [message],
        nextCursor: null,
        lastSeen: [],
      });
    });

    it('uses the stored form of a chat ID given in upper case', async () => {
      const message = await send(a, 'hi', chatId.toUpperCase());

      expect(message.chatId).toBe(chatId);
      await expect(list(b)).resolves.toMatchObject({ items: [message] });
    });

    it.each([
      ['4000 characters', 'x'.repeat(4000)],
      ['4000 emoji', '😀'.repeat(4000)],
      ['text in several scripts', 'வணக்கம் مرحبا 你好 👨‍👩‍👧'],
    ])('accepts %s unchanged', async (_case, content) => {
      const message = await send(a, content);

      expect(message.content).toBe(content);
    });

    it.each([
      ['no content', {}],
      ['empty content', { content: '' }],
      ['only whitespace', { content: ' \n\t ' }],
      ['4001 characters', { content: 'x'.repeat(4001) }],
      ['a number', { content: 5 }],
      ['a NUL character', { content: 'a\u0000' }],
      ['half of a surrogate pair', { content: 'a\ud800b' }],
      ['a chosen sender', { content: 'hi', senderId: randomUUID() }],
      ['a chosen time', { content: 'hi', createdAt: '2000-01-01T00:00:00Z' }],
    ])('answers 400 to %s and stores nothing', async (_case, body) => {
      await post(a, chatId, body).expect(400);

      await expect(list(a)).resolves.toMatchObject({ items: [] });
    });
  });

  describe('GET /chat/:chatId/messages', () => {
    it('returns an empty page for a new chat', async () => {
      await expect(list(a)).resolves.toEqual({
        items: [],
        nextCursor: null,
        lastSeen: [],
      });
    });

    it('pages newest first', async () => {
      for (const content of ['one', 'two', 'three']) await send(a, content);

      const first = await list(b, '?limit=2');
      expect(contents(first)).toEqual(['three', 'two']);
      expect(first.nextCursor).toBe(first.items[1].id);

      const second = await list(b, `?limit=2&before=${first.nextCursor}`);
      expect(contents(second)).toEqual(['one']);
      expect(second.nextCursor).toBeNull();
    });

    it('returns 50 by default and 100 at most', async () => {
      const store = app.get(MessageStore, { strict: false });
      for (let i = 0; i < 101; i += 1) {
        await store.create(chatId, a.id, `${i}`);
      }

      await expect(list(a)).resolves.toHaveProperty('items.length', 50);
      await expect(list(a, '?limit=100')).resolves.toHaveProperty(
        'items.length',
        100,
      );
    });

    it.each([
      '?limit=0',
      '?limit=101',
      '?limit=-1',
      '?limit=2.5',
      '?limit=ten',
      '?limit=',
      '?limit=1&limit=2',
      '?before=short',
      `?before=${'a'.repeat(19)}%2F`,
      `?before=${'a'.repeat(20)}`,
      '?before=',
      '?offset=5',
    ])('answers 400 to %s', async (query) => {
      await get(a, chatId, query).expect(400);
    });

    it('rejects a cursor from another chat', async () => {
      const self = await createChat(a, { type: 'direct', participantId: a.id });
      const note = await send(a, 'note to self', self);

      await get(a, chatId, `?before=${note.id}`).expect(400);
    });
  });

  it('keeps outsiders and anonymous callers out', async () => {
    const message = await send(a, 'private');
    const own = await createChat(c, { type: 'direct', participantId: c.id });
    const notFound = {
      statusCode: 404,
      message: 'Chat not found',
      error: 'Not Found',
    };

    await get(c, chatId).expect(404, notFound);
    await post(c, chatId, { content: 'hi' }).expect(404, notFound);
    await get(c, randomUUID()).expect(404, notFound);
    // A guessed message ID does not reach into another chat.
    await get(c, own, `?before=${message.id}`).expect(400);
    await get(c, 'abc').expect(400);
    await server().get(`/chat/${chatId}/messages`).expect(401);
    await server()
      .post(`/chat/${chatId}/message/send`)
      .send({ content: 'hi' })
      .expect(401);
    await expect(list(a)).resolves.toHaveProperty('items.length', 1);
  });

  it('works in a self chat', async () => {
    const self = await createChat(a, { type: 'direct', participantId: a.id });

    await send(a, 'remember', self);

    await expect(list(a, '', self)).resolves.toHaveProperty('items.length', 1);
  });

  describe('history in a group', () => {
    let group: string;

    beforeEach(async () => {
      group = await createChat(a, {
        type: 'group',
        name: 'Team',
        participantIds: [b.id],
      });
    });

    const membership = (call: request.Test) =>
      call.set('Authorization', bearer(a));
    const add = (user: TestUser) =>
      membership(server().post(`/chat/${group}/members`))
        .send({ userId: user.id })
        .expect(201);
    const remove = (user: TestUser) =>
      membership(server().delete(`/chat/${group}/members/${user.id}`)).expect(
        204,
      );

    it('shows founding members the very first message', async () => {
      await send(a, 'first', group);

      expect(contents(await list(b, '', group))).toEqual(['first']);
    });

    it('shows a later member only what came after', async () => {
      const early = await send(a, 'before joining', group);
      await add(c);

      expect(contents(await list(c, '', group))).toEqual([]);
      await expect(chatList(c)).resolves.toMatchObject([{ lastMessage: null }]);

      const late = await send(b, 'after joining', group);

      expect(contents(await list(c, '', group))).toEqual(['after joining']);
      await get(c, group, `?before=${early.id}`).expect(400);
      expect(contents(await list(c, `?before=${late.id}`, group))).toEqual([]);
      expect(contents(await list(b, '', group))).toEqual([
        'after joining',
        'before joining',
      ]);
      await expect(chatList(c)).resolves.toMatchObject([
        { lastMessage: { id: late.id, preview: 'after joining' } },
      ]);
    });

    it('starts again for a member who is removed and added back', async () => {
      await add(c);
      await send(a, 'while there', group);
      await remove(c);
      await get(c, group).expect(404);
      await post(c, group, { content: 'hi' }).expect(404);
      await send(a, 'while away', group);

      await add(c);

      expect(contents(await list(c, '', group))).toEqual([]);
    });
  });

  describe('GET /user/:userId/chats', () => {
    it('shows the latest message and puts that chat first', async () => {
      const quiet = await createChat(a, {
        type: 'direct',
        participantId: c.id,
      });
      await expect(chatList(a)).resolves.toMatchObject([
        { id: quiet, lastMessage: null },
        { id: chatId, lastMessage: null },
      ]);

      await send(a, 'x'.repeat(10));
      const latest = await send(b, 'y'.repeat(300));

      const items = await chatList(a);
      expect(items.map((item) => item.id)).toEqual([chatId, quiet]);
      expect(items[0].lastMessage).toEqual({
        id: latest.id,
        senderId: b.id,
        preview: 'y'.repeat(200),
        createdAt: latest.createdAt,
      });
      expect(items[0].participantLastSeenAt).toBeNull();
    });
  });

  it('answers 503 when Firestore is unavailable', async () => {
    jest
      .spyOn(app.get(MessageStore, { strict: false }), 'list')
      .mockRejectedValue(
        Object.assign(new Error('14 UNAVAILABLE: 10.0.0.1'), { code: 14 }),
      );

    await get(a, chatId).expect(503, {
      statusCode: 503,
      message: 'Service temporarily unavailable',
      error: 'Service Unavailable',
    });
  });
});
