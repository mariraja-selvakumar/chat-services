import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import { LastSeenStore } from '../../src/messaging/last-seen.store';
import { MessageStore } from '../../src/messaging/message.store';
import { createApp } from '../setup/create-app';
import { signUp, TestUser } from '../setup/test-client';
import { emptyTables, prepareTestDatabase } from '../setup/test-database';
import { emptyFirestore } from '../setup/test-firestore';

describe('Hostile and unusual requests (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let a: TestUser;
  let b: TestUser;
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
    a = await signUp(app, 'asha');
    b = await signUp(app, 'bala');
    const chat = await authed(server().post('/chat/create'))
      .send({ type: 'direct', participantId: b.id })
      .expect(201);
    chatId = (chat.body as { id: string }).id;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await emptyTables(dataSource);
    await emptyFirestore();
    await app.close();
  });

  const server = () => request(app.getHttpServer());
  const authed = (call: request.Test) =>
    call.set('Authorization', `Bearer ${a.token}`);
  const raw = (path: string, json: string) =>
    authed(server().post(path))
      .set('Content-Type', 'application/json')
      .send(json);

  const bodyRoutes: [string, () => string][] = [
    ['register', () => '/auth/register'],
    ['login', () => '/auth/login'],
    ['refresh', () => '/auth/refresh'],
    ['logout', () => '/auth/logout'],
    ['create chat', () => '/chat/create'],
    ['send', () => `/chat/${chatId}/message/send`],
    ['add member', () => `/chat/${chatId}/members`],
    ['last seen', () => `/chat/${chatId}/lastseen`],
  ];

  const messageCount = async (): Promise<number> => {
    const response = await authed(
      server().get(`/chat/${chatId}/messages`),
    ).expect(200);
    return (response.body as { items: unknown[] }).items.length;
  };

  describe.each(bodyRoutes)('%s', (_name, path) => {
    const deepArray = `{"content":${'['.repeat(40_000)}${']'.repeat(40_000)}}`;
    const deepObject = `${'{"a":'.repeat(15_000)}1${'}'.repeat(15_000)}`;

    it.each([
      ['a deeply nested array', deepArray],
      ['a deeply nested object', deepObject],
    ])('answers 400 to %s', async (_case, json) => {
      await raw(path(), json).expect(400);
    });
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'refuses a message that also has "%s", and stores nothing',
    async (key) => {
      await raw(
        `/chat/${chatId}/message/send`,
        `{"content":"hi","${key}":1}`,
      ).expect(400, {
        statusCode: 400,
        message: [`property ${key} should not exist`],
        error: 'Bad Request',
      });

      await expect(messageCount()).resolves.toBe(0);
    },
  );

  it.each(['constructor=1', '__proto__=1', 'toString=1'])(
    'refuses the query ?%s',
    async (query) => {
      await authed(server().get(`/chat/${chatId}/messages?${query}`)).expect(
        400,
      );
    },
  );

  // The parser's own message would quote the password back.
  it.each([
    '{"email":"a@example.test","password":Secret123}',
    '{"password":"Secret123" "x":1}',
    '{"password":"Secret123",',
  ])('does not quote the request when %s is not JSON', async (json) => {
    await raw('/auth/login', json).expect(400, {
      statusCode: 400,
      message: 'Request body is not valid JSON',
      error: 'Bad Request',
    });
  });

  it('answers 413 to a body over the limit', async () => {
    await raw('/auth/login', `{"email":"${'x'.repeat(200_000)}"}`).expect(413);
  });

  it('answers 415 to an unknown character set', async () => {
    await authed(server().post('/auth/login'))
      .set('Content-Type', 'application/json; charset=klingon')
      .send('{}')
      .expect(415);
  });

  it('answers 400 to a path that cannot be decoded', async () => {
    await authed(server().get('/chat/%ZZ/messages')).expect(400);
  });

  const unavailable = () =>
    Object.assign(new Error('14 UNAVAILABLE: 10.0.0.1:443'), { code: 14 });

  it.each<[string, () => void, () => request.Test]>([
    [
      'send',
      () =>
        jest
          .spyOn(app.get(MessageStore, { strict: false }), 'create')
          .mockRejectedValue(unavailable()),
      () =>
        server().post(`/chat/${chatId}/message/send`).send({ content: 'hi' }),
    ],
    [
      'mark read',
      () =>
        jest
          .spyOn(app.get(MessageStore, { strict: false }), 'markRead')
          .mockRejectedValue(unavailable()),
      () => server().post(`/chat/${chatId}/message/${'a'.repeat(20)}/read`),
    ],
    [
      'last seen',
      () =>
        jest
          .spyOn(app.get(LastSeenStore, { strict: false }), 'touch')
          .mockRejectedValue(unavailable()),
      () => server().post(`/chat/${chatId}/lastseen`),
    ],
    [
      'chat list',
      () =>
        jest
          .spyOn(app.get(MessageStore, { strict: false }), 'lastMessages')
          .mockRejectedValue(unavailable()),
      () => server().get(`/user/${a.id}/chats`),
    ],
  ])(
    'answers 503 without details when Firestore fails on %s',
    async (_route, fail, call) => {
      fail();

      await authed(call()).expect(503, {
        statusCode: 503,
        message: 'Service temporarily unavailable',
        error: 'Service Unavailable',
      });
    },
  );
});
