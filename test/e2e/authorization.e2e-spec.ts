import { randomUUID } from 'node:crypto';

import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import { createApp } from '../setup/create-app';
import { signUp, TestUser } from '../setup/test-client';
import { emptyTables, prepareTestDatabase } from '../setup/test-database';
import { emptyFirestore } from '../setup/test-firestore';

type Method = 'get' | 'post' | 'delete';

interface Call {
  method: Method;
  path: string;
  body?: object;
}

// The matrix in docs/10-testing-strategy.md, plus the anonymous column.
describe('Authorization (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let a: TestUser;
  let b: TestUser;
  let c: TestUser;
  let d: TestUser;
  let direct: { chatId: string; messageId: string };
  let group: { chatId: string; messageId: string };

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
    c = await signUp(app, 'chen');
    d = await signUp(app, 'devi');
  });

  // A fresh group each time, because some rows change membership.
  beforeEach(async () => {
    direct = await chatWithMessage({ type: 'direct', participantId: b.id });
    group = await chatWithMessage({
      type: 'group',
      name: 'Team',
      participantIds: [b.id, d.id],
    });
  });

  afterAll(async () => {
    await emptyTables(dataSource);
    await emptyFirestore();
    await app.close();
  });

  function send(user: TestUser | null, { method, path, body }: Call) {
    const call: request.Test = request(app.getHttpServer())[method](path);
    if (user) void call.set('Authorization', `Bearer ${user.token}`);
    return body ? call.send(body) : call;
  }

  /** A chat created by A, holding one message from A. */
  async function chatWithMessage(
    body: object,
  ): Promise<{ chatId: string; messageId: string }> {
    const chat = await send(a, {
      method: 'post',
      path: '/chat/create',
      body,
    });
    const chatId = (chat.body as { id: string }).id;
    const message = await send(a, {
      method: 'post',
      path: `/chat/${chatId}/message/send`,
      body: { content: 'hello' },
    }).expect(201);
    return { chatId, messageId: (message.body as { id: string }).id };
  }

  const messageRoutes: [string, (chat: typeof direct) => Call][] = [
    [
      'send',
      ({ chatId }) => ({
        method: 'post',
        path: `/chat/${chatId}/message/send`,
        body: { content: 'hi' },
      }),
    ],
    [
      'list',
      ({ chatId }) => ({ method: 'get', path: `/chat/${chatId}/messages` }),
    ],
    [
      'mark read',
      ({ chatId, messageId }) => ({
        method: 'post',
        path: `/chat/${chatId}/message/${messageId}/read`,
      }),
    ],
    [
      'last seen',
      ({ chatId }) => ({ method: 'post', path: `/chat/${chatId}/lastseen` }),
    ],
  ];

  interface Row {
    action: string;
    call: () => Call;
    /** Statuses for A, B, the outsider C and a caller without a token. */
    expected: [number, number, number, number];
  }

  const messageRows = (
    kind: 'direct' | 'group',
    chat: () => typeof direct,
  ): Row[] => {
    const statuses: Record<string, Row['expected']> = {
      send: [201, 201, 404, 401],
      list: [200, 200, 404, 401],
      // A sent the message.
      'mark read': [400, 200, 404, 401],
      'last seen': [200, 200, 404, 401],
    };
    return messageRoutes.map(([name, call]) => ({
      action: `${name} (${kind})`,
      call: () => call(chat()),
      expected: statuses[name],
    }));
  };

  const rows: Row[] = [
    ...messageRows('direct', () => direct),
    ...messageRows('group', () => group),
    {
      action: "A's chat list",
      call: () => ({ method: 'get', path: `/user/${a.id}/chats` }),
      expected: [200, 403, 403, 401],
    },
    {
      action: 'list members',
      call: () => ({ method: 'get', path: `/chat/${group.chatId}/members` }),
      expected: [200, 200, 404, 401],
    },
    {
      action: 'add a member',
      call: () => ({
        method: 'post',
        path: `/chat/${group.chatId}/members`,
        body: { userId: c.id },
      }),
      expected: [201, 403, 404, 401],
    },
    {
      action: 'remove another member',
      call: () => ({
        method: 'delete',
        path: `/chat/${group.chatId}/members/${d.id}`,
      }),
      expected: [204, 403, 404, 401],
    },
  ];

  const actors: [string, number, () => TestUser | null][] = [
    ['A', 0, () => a],
    ['B', 1, () => b],
    ['outsider C', 2, () => c],
    ['no token', 3, () => null],
  ];

  describe.each(actors)('%s', (_name, column, user) => {
    it.each(rows)('$action', async ({ call, expected }) => {
      await send(user(), call()).expect(expected[column]);
    });
  });

  it.each([
    ['the admin', () => a, 204],
    ['a member', () => b, 204],
    ['an outsider', () => c, 404],
    ['a caller without a token', () => null, 401],
  ])('answers %s leaving the group', async (_name, user, status) => {
    const self = user()?.id ?? b.id;

    await send(user(), {
      method: 'delete',
      path: `/chat/${group.chatId}/members/${self}`,
    }).expect(status);
  });

  it('gives a removed member 404 on every chat route', async () => {
    const { chatId } = group;
    await send(a, {
      method: 'delete',
      path: `/chat/${chatId}/members/${b.id}`,
    }).expect(204);

    const calls: Call[] = [
      ...messageRoutes.map(([, call]) => call(group)),
      { method: 'get', path: `/chat/${chatId}/members` },
      {
        method: 'post',
        path: `/chat/${chatId}/members`,
        body: { userId: c.id },
      },
      { method: 'delete', path: `/chat/${chatId}/members/${d.id}` },
    ];
    for (const call of calls) {
      await send(b, call).expect(404);
    }
  });

  // Reads the routes from the application, so a new one cannot be forgotten.
  describe('every route', () => {
    const publicRoutes = [
      'post /auth/login',
      'post /auth/logout',
      'post /auth/refresh',
      'post /auth/register',
    ];
    const protectedRoutes = [
      'delete /chat/{chatId}/members/{userId}',
      'get /chat/{chatId}/members',
      'get /chat/{chatId}/messages',
      'get /user/{userId}/chats',
      'post /chat/create',
      'post /chat/{chatId}/lastseen',
      'post /chat/{chatId}/members',
      'post /chat/{chatId}/message/send',
      'post /chat/{chatId}/message/{messageId}/read',
    ];
    const toCall = (route: string, chatId: string): Call => {
      const [method, path] = route.split(' ');
      return {
        method: method as Method,
        path: path
          .replace('{chatId}', chatId)
          .replace('{userId}', randomUUID())
          .replace('{messageId}', 'a'.repeat(20)),
      };
    };

    it('is one of the routes listed here', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const found = Object.entries(document.paths).flatMap(([path, methods]) =>
        Object.keys(methods).map((method) => `${method} ${path}`),
      );

      expect(found.sort()).toEqual(
        [...publicRoutes, ...protectedRoutes].sort(),
      );
    });

    it.each(protectedRoutes)('%s needs a token', async (route) => {
      await send(null, toCall(route, group.chatId)).expect(401);
    });

    it.each(protectedRoutes.filter((route) => route.includes('{chatId}')))(
      '%s hides the chat from an outsider',
      async (route) => {
        await send(c, toCall(route, group.chatId)).expect(404, {
          statusCode: 404,
          message: 'Chat not found',
          error: 'Not Found',
        });
      },
    );
  });
});
