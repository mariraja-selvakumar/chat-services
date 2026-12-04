import { randomUUID } from 'node:crypto';

import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import type { LastSeenResponseDto } from '../../src/messaging/dto/last-seen.dto';
import type { MessageListDto } from '../../src/messaging/dto/message-response.dto';
import type { ReadReceiptDto } from '../../src/messaging/dto/read-receipt.dto';
import type { ChatListDto } from '../../src/user-chats/dto/chat-list.dto';
import { createApp } from '../setup/create-app';
import { emptyTables, prepareTestDatabase } from '../setup/test-database';
import { emptyFirestore } from '../setup/test-firestore';

interface TestUser {
  id: string;
  token: string;
}

const chatNotFound = {
  statusCode: 404,
  message: 'Chat not found',
  error: 'Not Found',
};
const messageNotFound = {
  statusCode: 404,
  message: 'Message not found',
  error: 'Not Found',
};

describe('Read receipts and last seen (e2e)', () => {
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
    await emptyTables(dataSource);
    await emptyFirestore();
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => request(app.getHttpServer());
  const authed = (call: request.Test, user: TestUser) =>
    call.set('Authorization', `Bearer ${user.token}`);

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
    const response = await authed(server().post('/chat/create'), creator)
      .send(body)
      .expect(201);
    return (response.body as { id: string }).id;
  }

  async function send(
    user: TestUser,
    content: string,
    chat = chatId,
  ): Promise<string> {
    const response = await authed(
      server().post(`/chat/${chat}/message/send`),
      user,
    )
      .send({ content })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  const markRead = (user: TestUser, messageId: string, chat = chatId) =>
    authed(server().post(`/chat/${chat}/message/${messageId}/read`), user);
  const seen = (user: TestUser, chat = chatId) =>
    authed(server().post(`/chat/${chat}/lastseen`), user);

  async function list(user: TestUser, chat = chatId): Promise<MessageListDto> {
    const response = await authed(
      server().get(`/chat/${chat}/messages`),
      user,
    ).expect(200);
    return response.body as MessageListDto;
  }

  async function chatList(user: TestUser): Promise<ChatListDto['items']> {
    const response = await authed(
      server().get(`/user/${user.id}/chats`),
      user,
    ).expect(200);
    return (response.body as ChatListDto).items;
  }

  async function lastSeenAt(user: TestUser, chat = chatId): Promise<string> {
    const response = await seen(user, chat).expect(200);
    return (response.body as LastSeenResponseDto).lastSeenAt;
  }

  describe('POST /chat/:chatId/message/:messageId/read', () => {
    it('records the read once and shows it in the list', async () => {
      const messageId = await send(a, 'hello');

      const first = await markRead(b, messageId).expect(200);
      const receipt = first.body as ReadReceiptDto;
      expect(receipt).toEqual({
        messageId,
        userId: b.id,
        readAt: expect.any(String) as string,
      });
      await markRead(b, messageId).expect(200, receipt);

      const { items } = await list(a);
      expect(items[0].readBy).toEqual({ [b.id]: receipt.readAt });
    });

    it('refuses the sender', async () => {
      const messageId = await send(a, 'mine');

      await markRead(a, messageId).expect(400, {
        statusCode: 400,
        message: 'You cannot mark your own message as read',
        error: 'Bad Request',
      });
    });

    it('answers 404 for a message that does not exist', async () => {
      await markRead(b, 'a'.repeat(20)).expect(404, messageNotFound);
    });

    it('does not reach into another chat', async () => {
      const messageId = await send(a, 'private');
      const own = await createChat(c, { type: 'direct', participantId: c.id });

      await markRead(c, messageId).expect(404, chatNotFound);
      await markRead(c, messageId, own).expect(404, messageNotFound);
      await expect(list(a)).resolves.toMatchObject({
        items: [{ readBy: {} }],
      });
    });

    it.each(['short', 'a'.repeat(21), `${'a'.repeat(19)}-`, '%2E%2E'])(
      'answers 400 to the message ID %s',
      async (messageId) => {
        await markRead(b, messageId).expect(400);
      },
    );

    it('accepts no body fields', async () => {
      const messageId = await send(a, 'hello');

      await markRead(b, messageId).send({ userId: c.id }).expect(400);
      await markRead(b, messageId)
        .send({ readAt: '2000-01-01T00:00:00Z' })
        .expect(400);
      await markRead(b, messageId).send({}).expect(200);
    });

    it('does not let a later member mark earlier messages', async () => {
      const group = await createChat(a, {
        type: 'group',
        name: 'Team',
        participantIds: [b.id],
      });
      const early = await send(a, 'before', group);
      await authed(server().post(`/chat/${group}/members`), a)
        .send({ userId: c.id })
        .expect(201);
      const late = await send(a, 'after', group);

      await markRead(c, early, group).expect(404, messageNotFound);
      await markRead(c, late, group).expect(200);
      await markRead(b, early, group).expect(200);
      await markRead(b, late, group).expect(200);

      const { items } = await list(a, group);
      expect(Object.keys(items[0].readBy).sort()).toEqual([b.id, c.id].sort());
      expect(Object.keys(items[1].readBy)).toEqual([b.id]);
    });
  });

  describe('POST /chat/:chatId/lastseen', () => {
    it('records and overwrites the time for the caller', async () => {
      const response = await seen(a).expect(200);
      const first = response.body as LastSeenResponseDto;
      expect(first).toEqual({
        chatId,
        userId: a.id,
        lastSeenAt: expect.any(String) as string,
      });

      const second = await lastSeenAt(a);

      expect(Date.parse(second)).toBeGreaterThan(Date.parse(first.lastSeenAt));
      await expect(list(b)).resolves.toMatchObject({
        lastSeen: [{ userId: a.id, lastSeenAt: second }],
      });
    });

    it('accepts no body fields', async () => {
      await seen(a).send({ userId: b.id }).expect(400);
      await seen(a).send({ lastSeenAt: '2000-01-01T00:00:00Z' }).expect(400);

      await expect(list(a)).resolves.toMatchObject({ lastSeen: [] });
    });

    it('is not updated by listing or sending', async () => {
      await send(a, 'hello');
      await list(b);

      await expect(list(a)).resolves.toMatchObject({
        lastSeen: [],
        items: [{ readBy: {} }],
      });
    });

    it('shows only current members', async () => {
      const group = await createChat(a, {
        type: 'group',
        name: 'Team',
        participantIds: [b.id, c.id],
      });
      for (const user of [a, b, c]) await seen(user, group).expect(200);

      await authed(server().delete(`/chat/${group}/members/${c.id}`), c).expect(
        204,
      );

      const { lastSeen } = await list(a, group);
      expect(lastSeen.map((entry) => entry.userId).sort()).toEqual(
        [a.id, b.id].sort(),
      );
      await seen(c, group).expect(404, chatNotFound);
    });
  });

  it("shows the other participant's last seen in the chat list", async () => {
    const group = await createChat(a, {
      type: 'group',
      name: 'Team',
      participantIds: [b.id],
    });
    const self = await createChat(a, { type: 'direct', participantId: a.id });
    await seen(b, group).expect(200);
    const byChat = async (user: TestUser) =>
      Object.fromEntries(
        (await chatList(user)).map((item) => [
          item.id,
          item.participantLastSeenAt,
        ]),
      );

    await expect(byChat(a)).resolves.toEqual({
      [chatId]: null,
      [group]: null,
      [self]: null,
    });

    const bSeen = await lastSeenAt(b);
    const aSelf = await lastSeenAt(a, self);

    await expect(byChat(a)).resolves.toEqual({
      [chatId]: bSeen,
      [group]: null,
      [self]: aSelf,
    });
    // B sees A's value, which was never recorded.
    await expect(byChat(b)).resolves.toMatchObject({ [chatId]: null });
  });

  it('keeps outsiders and anonymous callers out', async () => {
    const messageId = await send(a, 'private');

    await seen(c).expect(404, chatNotFound);
    await seen(a, randomUUID()).expect(404, chatNotFound);
    await seen(a, 'abc').expect(400);
    await server().post(`/chat/${chatId}/lastseen`).expect(401);
    await server()
      .post(`/chat/${chatId}/message/${messageId}/read`)
      .expect(401);
    await expect(list(a)).resolves.toMatchObject({ lastSeen: [] });
  });

  it('works in a self chat, where nothing can be marked', async () => {
    const self = await createChat(a, { type: 'direct', participantId: a.id });
    const messageId = await send(a, 'note', self);

    await markRead(a, messageId, self).expect(400);
    await seen(a, self).expect(200);
    await expect(list(a, self)).resolves.toMatchObject({
      items: [{ readBy: {} }],
      lastSeen: [{ userId: a.id }],
    });
  });
});
